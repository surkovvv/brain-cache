import { describe, expect, it } from "vitest";
import { attachConcepts } from "@/lib/concepts";
import { getCard, getConceptDetail, getDb, getDocument, listCards, listConcepts, mapHighlight, normalizeConceptName, transaction } from "@/lib/db";

describe("SQLite persistence", () => {
  it("stores progress, highlights, and case-insensitive concept links", () => {
    const db = getDb();
    const documentId = crypto.randomUUID();
    const highlightId = crypto.randomUUID();
    const cardId = crypto.randomUUID();
    const imageHash = "a".repeat(64);
    const now = new Date().toISOString();
    transaction((tx) => {
      tx.prepare(`INSERT INTO documents(id, source_url, normalized_url, type, status, title, created_at, updated_at) VALUES (?, ?, ?, 'html', 'ready', 'Memory', ?, ?)`)
        .run(documentId, "https://example.org/memory", `https://example.org/memory?id=${documentId}`, now, now);
      tx.prepare("INSERT INTO reading_progress(document_id, locator_json, percentage, updated_at) VALUES (?, ?, ?, ?)")
        .run(documentId, JSON.stringify({ kind: "html", blockId: "block-4" }), 0.42, now);
      tx.prepare(`INSERT INTO highlights(id, document_id, quoted_text, selector_json, thesis, thought, application, created_at, updated_at) VALUES (?, ?, 'Retrieval depends on cues.', ?, '', '', '', ?, ?)`)
        .run(highlightId, documentId, JSON.stringify({ kind: "html", startBlockId: "block-1", startOffset: 0, endBlockId: "block-1", endOffset: 26, exact: "Retrieval depends on cues.", prefix: "", suffix: "" }), now, now);
      attachConcepts(tx, highlightId, [" Cue-dependent retrieval ", "cue-dependent   retrieval"]);
      tx.prepare("INSERT INTO blobs(hash, mime_type, size, created_at) VALUES (?, 'image/png', 128, ?)").run(imageHash, now);
      tx.prepare(`INSERT INTO cards(id, document_id, quoted_text, selector_json, question, answer, image_blob_hash, image_filename, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(cardId, documentId, "Retrieval depends on cues.", JSON.stringify({ kind: "html", startBlockId: "block-1", startOffset: 0, endBlockId: "block-1", endOffset: 26, exact: "Retrieval depends on cues.", prefix: "", suffix: "" }), "What does retrieval depend on?", "Cues.", imageHash, "cue.png", now, now);
    });

    expect(getDocument(documentId)?.progress?.percentage).toBe(0.42);
    const highlightRow = db.prepare("SELECT * FROM highlights WHERE id = ?").get(highlightId) as Record<string, unknown>;
    expect(mapHighlight(highlightRow).concepts).toHaveLength(1);
    expect(listConcepts("CUE")).toHaveLength(1);
    const concept = listConcepts()[0];
    expect(getConceptDetail(concept.id)?.documents[0].highlights[0].id).toBe(highlightId);
    expect(normalizeConceptName("  A   Concept ")).toBe("a concept");
    expect(getCard(cardId)?.selector.kind).toBe("html");
    expect(getCard(cardId)?.image).toEqual({ hash: imageHash, mimeType: "image/png", size: 128, filename: "cue.png" });
    expect(listCards(documentId)[0].document.title).toBe("Memory");
  });
});
