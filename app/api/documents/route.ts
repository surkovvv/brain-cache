import { NextResponse } from "next/server";
import { listDocuments } from "@/lib/db";
import { resumeImports } from "@/lib/import/service";

export const runtime = "nodejs";

export async function GET() {
  resumeImports();
  return NextResponse.json(listDocuments());
}
