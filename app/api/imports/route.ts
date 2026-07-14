import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { createImport, resumeImports } from "@/lib/import/service";

export const runtime = "nodejs";

const bodySchema = z.object({ url: z.string().url().max(4_000) });

export async function POST(request: NextRequest) {
  try {
    resumeImports();
    const { url } = bodySchema.parse(await request.json());
    const result = createImport(url);
    return NextResponse.json(result, { status: result.existing ? 200 : 202 });
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 422);
  }
}
