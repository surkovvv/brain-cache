import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { readCardImage } from "@/lib/card-images";
import { createCardSchema } from "@/lib/validation";
import { getDb, getDocument, listCards, mapCard } from "@/lib/db";
import { putBlob } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return NextResponse.json(listCards(request.nextUrl.searchParams.get("documentId") || undefined));
}

export async function POST(request: Request) {
  try {
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    let rawInput: unknown;
    let imageFile: File | null = null;
    if (multipart) {
      const form = await request.formData();
      const payload = form.get("payload");
      if (typeof payload !== "string") return NextResponse.json({ error: "Card payload is required" }, { status: 400 });
      rawInput = JSON.parse(payload);
      const image = form.get("image");
      if (image && typeof image !== "string") imageFile = image;
    } else {
      rawInput = await request.json();
    }
    const input = createCardSchema.parse(rawInput);
    if (!getDocument(input.documentId)) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    if (input.selector.exact !== input.quotedText) return NextResponse.json({ error: "Selector quote must match quotedText" }, { status: 400 });
    const image = imageFile ? await readCardImage(imageFile) : null;
    const storedImage = image ? putBlob(image.data, image.mimeType) : null;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    getDb().prepare(`
      INSERT INTO cards(id, document_id, quoted_text, selector_json, question, answer, image_blob_hash, image_filename, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.documentId, input.quotedText, JSON.stringify(input.selector), input.question, input.answer, storedImage?.hash || null, image?.filename || null, now, now);
    const row = getDb().prepare("SELECT * FROM cards WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json(mapCard(row), { status: 201 });
  } catch (error) {
    return apiError(error, error instanceof z.ZodError ? 400 : 500);
  }
}
