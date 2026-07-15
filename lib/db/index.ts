import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "@/lib/config";
import { migrations } from "@/lib/db/migrations";
import type {
  CardListItem,
  CardRecord,
  ConceptDetail,
  ConceptRecord,
  DocumentRecord,
  HighlightRecord,
  ImportJobRecord,
  ReadingProgress,
} from "@/lib/types";

type SqlRow = Record<string, unknown>;

const globalForDb = globalThis as unknown as {
  knowledgeDb?: DatabaseSync;
  knowledgeDbSchemaVersion?: number;
};
const latestMigrationVersion = migrations.at(-1)?.version ?? 0;

function migrate(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    (database.prepare("SELECT version FROM schema_migrations").all() as SqlRow[]).map((row) => Number(row.version)),
  );
  for (const migration of migrations) {
    if (applied.has(migration.version)) continue;
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(migration.sql);
      database
        .prepare("INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)")
        .run(migration.version, new Date().toISOString());
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
}

export function getDb() {
  if (!globalForDb.knowledgeDb) {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const database = new DatabaseSync(path.join(config.dataDir, "knowledge.sqlite"));
    database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    globalForDb.knowledgeDb = database;
  }
  // Next.js keeps this connection across hot reloads. Re-check the schema when
  // application code introduces a newer migration than the open connection saw.
  if (globalForDb.knowledgeDbSchemaVersion !== latestMigrationVersion) {
    migrate(globalForDb.knowledgeDb);
    globalForDb.knowledgeDbSchemaVersion = latestMigrationVersion;
  }
  return globalForDb.knowledgeDb;
}

const parse = <T>(value: unknown, fallback: T): T => {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

function mapProgress(row: SqlRow | undefined): ReadingProgress | null {
  if (!row?.progress_locator) return null;
  return {
    documentId: String(row.id),
    locator: parse<Record<string, unknown>>(row.progress_locator, {}),
    percentage: Number(row.progress_percentage ?? 0),
    updatedAt: String(row.progress_updated_at),
  };
}

export function mapDocument(row: SqlRow): DocumentRecord {
  return {
    id: String(row.id),
    sourceUrl: String(row.source_url),
    canonicalUrl: row.canonical_url ? String(row.canonical_url) : null,
    type: row.type ? (String(row.type) as DocumentRecord["type"]) : null,
    status: String(row.status) as DocumentRecord["status"],
    title: String(row.title),
    author: row.author ? String(row.author) : null,
    siteName: row.site_name ? String(row.site_name) : null,
    publishedAt: row.published_at ? String(row.published_at) : null,
    rawBlobHash: row.raw_blob_hash ? String(row.raw_blob_hash) : null,
    contentBlobHash: row.content_blob_hash ? String(row.content_blob_hash) : null,
    outline: parse(row.outline_json, []),
    metadata: parse(row.metadata_json, {}),
    warnings: parse(row.warnings_json, []),
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    progress: mapProgress(row),
  };
}

const documentSelect = `
  SELECT d.*, p.locator_json AS progress_locator, p.percentage AS progress_percentage,
         p.updated_at AS progress_updated_at
  FROM documents d LEFT JOIN reading_progress p ON p.document_id = d.id
`;

export function listDocuments(): DocumentRecord[] {
  return (getDb().prepare(`${documentSelect} ORDER BY d.updated_at DESC`).all() as SqlRow[]).map(mapDocument);
}

export function getDocument(id: string): DocumentRecord | null {
  const row = getDb().prepare(`${documentSelect} WHERE d.id = ?`).get(id) as SqlRow | undefined;
  return row ? mapDocument(row) : null;
}

export function getDocumentByUrl(normalizedUrl: string): DocumentRecord | null {
  const row = getDb().prepare(`${documentSelect} WHERE d.normalized_url = ?`).get(normalizedUrl) as SqlRow | undefined;
  return row ? mapDocument(row) : null;
}

export function getImportJob(id: string): ImportJobRecord | null {
  const row = getDb().prepare("SELECT * FROM import_jobs WHERE id = ?").get(id) as SqlRow | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    documentId: String(row.document_id),
    status: String(row.status) as ImportJobRecord["status"],
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listResumableImports(): ImportJobRecord[] {
  return (getDb().prepare("SELECT * FROM import_jobs WHERE status = 'importing'").all() as SqlRow[]).map((row) => ({
    id: String(row.id),
    documentId: String(row.document_id),
    status: "importing",
    error: null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

function conceptsForHighlight(highlightId: string): ConceptRecord[] {
  return (getDb().prepare(`
    SELECT c.id, c.name, c.created_at
    FROM concepts c JOIN highlight_concepts hc ON hc.concept_id = c.id
    WHERE hc.highlight_id = ? ORDER BY c.name COLLATE NOCASE
  `).all(highlightId) as SqlRow[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    createdAt: String(row.created_at),
  }));
}

export function mapHighlight(row: SqlRow): HighlightRecord {
  return {
    id: String(row.id),
    documentId: String(row.document_id),
    quotedText: String(row.quoted_text),
    selector: parse(row.selector_json, {} as HighlightRecord["selector"]),
    thesis: String(row.thesis ?? ""),
    thought: String(row.thought ?? ""),
    application: String(row.application ?? ""),
    concepts: conceptsForHighlight(String(row.id)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listHighlights(documentId?: string): HighlightRecord[] {
  const rows = documentId
    ? getDb().prepare("SELECT * FROM highlights WHERE document_id = ? ORDER BY created_at").all(documentId)
    : getDb().prepare("SELECT * FROM highlights ORDER BY created_at DESC").all();
  return (rows as SqlRow[]).map(mapHighlight);
}

export function mapCard(row: SqlRow): CardRecord {
  const imageHash = row.image_blob_hash ? String(row.image_blob_hash) : null;
  const imageRow = imageHash
    ? getDb().prepare("SELECT mime_type, size FROM blobs WHERE hash = ?").get(imageHash) as SqlRow | undefined
    : undefined;
  return {
    id: String(row.id),
    documentId: String(row.document_id),
    quotedText: String(row.quoted_text),
    selector: parse(row.selector_json, {} as CardRecord["selector"]),
    question: String(row.question),
    answer: String(row.answer),
    image: imageHash && imageRow ? {
      hash: imageHash,
      mimeType: String(imageRow.mime_type),
      size: Number(imageRow.size),
      filename: row.image_filename ? String(row.image_filename) : null,
    } : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getCard(id: string): CardRecord | null {
  const row = getDb().prepare("SELECT * FROM cards WHERE id = ?").get(id) as SqlRow | undefined;
  return row ? mapCard(row) : null;
}

export function listCards(documentId?: string): CardListItem[] {
  const where = documentId ? "WHERE c.document_id = ?" : "";
  const rows = getDb().prepare(`
    SELECT c.*, d.title AS document_title, d.type AS document_type, d.author AS document_author
    FROM cards c JOIN documents d ON d.id = c.document_id
    ${where}
    ORDER BY c.updated_at DESC
  `);
  const results = (documentId ? rows.all(documentId) : rows.all()) as SqlRow[];
  return results.map((row) => ({
    ...mapCard(row),
    document: {
      id: String(row.document_id),
      title: String(row.document_title),
      type: row.document_type ? (String(row.document_type) as DocumentRecord["type"]) : null,
      author: row.document_author ? String(row.document_author) : null,
    },
  }));
}

export function listConcepts(query = ""): ConceptRecord[] {
  const rows = query
    ? getDb().prepare("SELECT id, name, created_at FROM concepts WHERE normalized_name LIKE ? ORDER BY name COLLATE NOCASE LIMIT 20").all(`%${normalizeConceptName(query)}%`)
    : getDb().prepare("SELECT id, name, created_at FROM concepts ORDER BY name COLLATE NOCASE LIMIT 100").all();
  return (rows as SqlRow[]).map((row) => ({ id: String(row.id), name: String(row.name), createdAt: String(row.created_at) }));
}

export function getConceptDetail(id: string): ConceptDetail | null {
  const conceptRow = getDb().prepare("SELECT id, name, created_at FROM concepts WHERE id = ?").get(id) as SqlRow | undefined;
  if (!conceptRow) return null;
  const highlightRows = getDb().prepare(`
    SELECT h.* FROM highlights h
    JOIN highlight_concepts hc ON hc.highlight_id = h.id
    WHERE hc.concept_id = ? ORDER BY h.created_at DESC
  `).all(id) as SqlRow[];
  const grouped = new Map<string, ConceptDetail["documents"][number]>();
  for (const row of highlightRows) {
    const documentId = String(row.document_id);
    let group = grouped.get(documentId);
    if (!group) {
      const document = getDocument(documentId);
      if (!document) continue;
      group = {
        document: { id: document.id, title: document.title, type: document.type, author: document.author },
        highlights: [],
      };
      grouped.set(documentId, group);
    }
    group.highlights.push(mapHighlight(row));
  }
  return {
    id: String(conceptRow.id),
    name: String(conceptRow.name),
    createdAt: String(conceptRow.created_at),
    documents: [...grouped.values()],
  };
}

export function normalizeConceptName(name: string) {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function transaction<T>(operation: (database: DatabaseSync) => T): T {
  const database = getDb();
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation(database);
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
