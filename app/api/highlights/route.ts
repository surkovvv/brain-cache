import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { attachConcepts } from "@/lib/concepts";
import { createHighlightSchema } from "@/lib/validation";
import { getDb, getDocument, listHighlights, mapHighlight, transaction } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return NextResponse.json(listHighlights(request.nextUrl.searchParams.get("documentId") || undefined));
}

export async function POST(request: Request) {
  try {
    const input = createHighlightSchema.parse(await request.json());
    if (!getDocument(input.documentId)) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    if (input.selector.exact !== input.quotedText) return NextResponse.json({ error: "Selector quote must match quotedText" }, { status: 400 });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    transaction((db) => {
      db.prepare(`
        INSERT INTO highlights(id, document_id, quoted_text, selector_json, thesis, thought, application, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, input.documentId, input.quotedText, JSON.stringify(input.selector), input.thesis, input.thought, input.application, now, now);
      attachConcepts(db, id, input.concepts);
    });
    const row = getDb().prepare("SELECT * FROM highlights WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json(mapHighlight(row), { status: 201 });
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 500);
  }
}
