import { NextResponse } from "next/server";
import { getDb, getDocument } from "@/lib/db";
import { notFound } from "@/lib/api";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const document = getDocument(id);
  return document ? NextResponse.json(document) : notFound("Document not found");
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = getDb().prepare("DELETE FROM documents WHERE id = ?").run(id);
  return result.changes ? new NextResponse(null, { status: 204 }) : notFound("Document not found");
}
