import type { DatabaseSync } from "node:sqlite";
import { normalizeConceptName } from "@/lib/db";

export function attachConcepts(db: DatabaseSync, highlightId: string, names: string[]) {
  const now = new Date().toISOString();
  for (const rawName of [...new Set(names.map((name) => name.trim().replace(/\s+/g, " ")).filter(Boolean))]) {
    const normalized = normalizeConceptName(rawName);
    let concept = db.prepare("SELECT id FROM concepts WHERE normalized_name = ?").get(normalized) as { id: string } | undefined;
    if (!concept) {
      concept = { id: crypto.randomUUID() };
      db.prepare("INSERT INTO concepts(id, name, normalized_name, created_at) VALUES (?, ?, ?, ?)").run(concept.id, rawName, normalized, now);
    }
    db.prepare("INSERT OR IGNORE INTO highlight_concepts(highlight_id, concept_id) VALUES (?, ?)").run(highlightId, concept.id);
  }
}
