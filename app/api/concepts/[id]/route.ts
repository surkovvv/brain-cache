import { NextResponse } from "next/server";
import { getConceptDetail } from "@/lib/db";
import { notFound } from "@/lib/api";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const concept = getConceptDetail(id);
  return concept ? NextResponse.json(concept) : notFound("Concept not found");
}
