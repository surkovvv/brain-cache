import { NextResponse } from "next/server";
import { getImportJob } from "@/lib/db";
import { notFound } from "@/lib/api";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = getImportJob(id);
  return job ? NextResponse.json(job) : notFound("Import not found");
}
