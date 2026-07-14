import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { getDb, listConcepts, normalizeConceptName } from "@/lib/db";

export const runtime = "nodejs";

const schema = z.object({ name: z.string().trim().min(1).max(120) });

export async function GET(request: NextRequest) {
  return NextResponse.json(listConcepts(request.nextUrl.searchParams.get("q") || ""));
}

export async function POST(request: Request) {
  try {
    const { name } = schema.parse(await request.json());
    const normalized = normalizeConceptName(name);
    const existing = getDb().prepare("SELECT id, name, created_at FROM concepts WHERE normalized_name = ?").get(normalized) as
      | { id: string; name: string; created_at: string }
      | undefined;
    if (existing) return NextResponse.json({ id: existing.id, name: existing.name, createdAt: existing.created_at });
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    getDb().prepare("INSERT INTO concepts(id, name, normalized_name, created_at) VALUES (?, ?, ?, ?)").run(id, name, normalized, createdAt);
    return NextResponse.json({ id, name, createdAt }, { status: 201 });
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 500);
  }
}
