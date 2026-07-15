export const migrations = [
  {
    version: 1,
    sql: `
      CREATE TABLE documents (
        id TEXT PRIMARY KEY,
        source_url TEXT NOT NULL,
        normalized_url TEXT NOT NULL UNIQUE,
        canonical_url TEXT,
        type TEXT CHECK(type IN ('pdf', 'html')),
        status TEXT NOT NULL CHECK(status IN ('importing', 'ready', 'ready_with_warnings', 'failed')),
        title TEXT NOT NULL,
        author TEXT,
        site_name TEXT,
        published_at TEXT,
        raw_blob_hash TEXT,
        content_blob_hash TEXT,
        outline_json TEXT NOT NULL DEFAULT '[]',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        warnings_json TEXT NOT NULL DEFAULT '[]',
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE import_jobs (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE reading_progress (
        document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
        locator_json TEXT NOT NULL,
        percentage REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE highlights (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        quoted_text TEXT NOT NULL,
        selector_json TEXT NOT NULL,
        thesis TEXT NOT NULL DEFAULT '',
        thought TEXT NOT NULL DEFAULT '',
        application TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX highlights_document_idx ON highlights(document_id, created_at);

      CREATE TABLE concepts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        normalized_name TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE highlight_concepts (
        highlight_id TEXT NOT NULL REFERENCES highlights(id) ON DELETE CASCADE,
        concept_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
        PRIMARY KEY(highlight_id, concept_id)
      );

      CREATE TABLE blobs (
        hash TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE document_assets (
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        original_url TEXT NOT NULL,
        blob_hash TEXT REFERENCES blobs(hash),
        status TEXT NOT NULL CHECK(status IN ('ready', 'failed')),
        error TEXT,
        PRIMARY KEY(document_id, original_url)
      );
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE cards (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        quoted_text TEXT NOT NULL,
        selector_json TEXT NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX cards_document_idx ON cards(document_id, created_at);
    `,
  },
  {
    version: 3,
    sql: `
      ALTER TABLE cards ADD COLUMN image_blob_hash TEXT REFERENCES blobs(hash);
      ALTER TABLE cards ADD COLUMN image_filename TEXT;
    `,
  },
] as const;
