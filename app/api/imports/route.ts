import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { config } from "@/lib/config";
import { createImport, createLocalPdfImport, resumeImports } from "@/lib/import/service";

export const runtime = "nodejs";

const bodySchema = z.object({ url: z.string().url().max(4_000) });

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "PDF file is required." }, { status: 400 });
      }
      if (file.size <= 0) return NextResponse.json({ error: "PDF is empty." }, { status: 400 });
      if (file.size > config.maxPdfBytes) {
        return NextResponse.json(
          { error: `PDF exceeds the ${Math.round(config.maxPdfBytes / 1024 / 1024)} MiB limit.` },
          { status: 413 },
        );
      }
      const result = await createLocalPdfImport(file.name, new Uint8Array(await file.arrayBuffer()));
      return NextResponse.json(result, { status: result.existing ? 200 : 201 });
    }

    resumeImports();
    const { url } = bodySchema.parse(await request.json());
    const result = createImport(url);
    return NextResponse.json(result, { status: result.existing ? 200 : 202 });
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 422);
  }
}
