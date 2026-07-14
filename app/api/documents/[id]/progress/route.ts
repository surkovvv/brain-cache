import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { getDb, getDocument } from "@/lib/db";

export const runtime = "nodejs";

const schema = z.object({
  locator: z.record(z.string(), z.unknown()),
  percentage: z.number().min(0).max(1),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!getDocument(id)) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    const body = schema.parse(await request.json());
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO reading_progress(document_id, locator_json, percentage, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(document_id) DO UPDATE SET locator_json = excluded.locator_json,
        percentage = excluded.percentage, updated_at = excluded.updated_at
    `).run(id, JSON.stringify(body.locator), body.percentage, now);
    return NextResponse.json({ documentId: id, ...body, updatedAt: now });
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 500);
  }
}
