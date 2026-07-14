import fs from "node:fs";
import { getDocument } from "@/lib/db";
import { getBlob } from "@/lib/storage";
import { notFound } from "@/lib/api";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const document = getDocument(id);
  if (!document?.contentBlobHash) return notFound("Document content not found");
  const blob = getBlob(document.contentBlobHash);
  if (!blob) return notFound("Document blob not found");

  const range = request.headers.get("range")?.match(/bytes=(\d+)-(\d*)/);
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
    if (start >= blob.size || end < start) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${blob.size}` } });
    const length = end - start + 1;
    const buffer = Buffer.allocUnsafe(length);
    const file = fs.openSync(blob.path, "r");
    try { fs.readSync(file, buffer, 0, length, start); } finally { fs.closeSync(file); }
    return new Response(buffer, {
      status: 206,
      headers: {
        "Content-Type": blob.mimeType,
        "Content-Length": String(length),
        "Content-Range": `bytes ${start}-${end}/${blob.size}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  }

  return new Response(fs.readFileSync(blob.path), {
    headers: {
      "Content-Type": blob.mimeType,
      "Content-Length": String(blob.size),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
