import fs from "node:fs";
import { getBlob } from "@/lib/storage";
import { notFound } from "@/lib/api";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  const blob = getBlob(hash);
  if (!blob) return notFound("Asset not found");
  return new Response(fs.readFileSync(blob.path), {
    headers: {
      "Content-Type": blob.mimeType,
      "Content-Length": String(blob.size),
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
