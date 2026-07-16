import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, notFound } from "@/lib/api";
import { getCard, getDb, mapCard } from "@/lib/db";
import { updateCardSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const card = getCard(id);
  return card ? NextResponse.json(card) : notFound("Card not found");
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const input = updateCardSchema.parse(await request.json());
    if (!getCard(id)) return notFound("Card not found");
    const assignments: string[] = [];
    const values: string[] = [];
    for (const key of ["question", "answer"] as const) {
      if (input[key] !== undefined) { assignments.push(`${key} = ?`); values.push(input[key]); }
    }
    const now = new Date().toISOString();
    if (assignments.length) getDb().prepare(`UPDATE cards SET ${assignments.join(", ")}, updated_at = ? WHERE id = ?`).run(...values, now, id);
    const row = getDb().prepare("SELECT * FROM cards WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json(mapCard(row));
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 500);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = getDb().prepare("DELETE FROM cards WHERE id = ?").run(id);
  return result.changes ? new NextResponse(null, { status: 204 }) : notFound("Card not found");
}
