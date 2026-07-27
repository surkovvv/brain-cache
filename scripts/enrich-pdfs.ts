import fs from "node:fs";
import { getDb } from "@/lib/db";
import { extractPdfDocument } from "@/lib/import/pdf";
import { getBlob } from "@/lib/storage";

interface PdfRow {
  id: string;
  content_blob_hash: string;
  metadata_json: string;
}

async function main() {
  const rows = getDb().prepare(`
    SELECT id, content_blob_hash, metadata_json
    FROM documents
    WHERE type = 'pdf' AND content_blob_hash IS NOT NULL
  `).all() as unknown as PdfRow[];

  let updated = 0;
  for (const row of rows) {
    const blob = getBlob(row.content_blob_hash);
    if (!blob) continue;
    const extracted = await extractPdfDocument(fs.readFileSync(blob.path));
    const previousMetadata = JSON.parse(row.metadata_json || "{}") as Record<string, unknown>;
    getDb().prepare(`
      UPDATE documents
      SET title = COALESCE(?, title), author = COALESCE(?, author), outline_json = ?, metadata_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      extracted.title, extracted.author, JSON.stringify(extracted.outline),
      JSON.stringify({ ...previousMetadata, ...extracted.metadata }), new Date().toISOString(), row.id,
    );
    updated++;
  }

  console.log(`Enriched ${updated} PDF document${updated === 1 ? "" : "s"}.`);
}

void main();
