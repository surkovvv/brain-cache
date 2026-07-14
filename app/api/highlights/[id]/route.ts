import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, notFound } from "@/lib/api";
import { attachConcepts } from "@/lib/concepts";
import { getDb, mapHighlight, transaction } from "@/lib/db";
import { updateHighlightSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const input = updateHighlightSchema.parse(await request.json());
    const exists = getDb().prepare("SELECT id FROM highlights WHERE id = ?").get(id);
    if (!exists) return notFound("Highlight not found");
    const now = new Date().toISOString();
    transaction((db) => {
      const assignments: string[] = [];
      const values: string[] = [];
      for (const key of ["thesis", "thought", "application"] as const) {
        if (input[key] !== undefined) { assignments.push(`${key} = ?`); values.push(input[key]); }
      }
      if (assignments.length) db.prepare(`UPDATE highlights SET ${assignments.join(", ")}, updated_at = ? WHERE id = ?`).run(...values, now, id);
      else db.prepare("UPDATE highlights SET updated_at = ? WHERE id = ?").run(now, id);
      if (input.concepts) {
        db.prepare("DELETE FROM highlight_concepts WHERE highlight_id = ?").run(id);
        attachConcepts(db, id, input.concepts);
      }
    });
    const row = getDb().prepare("SELECT * FROM highlights WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json(mapHighlight(row));
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 500);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = getDb().prepare("DELETE FROM highlights WHERE id = ?").run(id);
  return result.changes ? new NextResponse(null, { status: 204 }) : notFound("Highlight not found");
}
