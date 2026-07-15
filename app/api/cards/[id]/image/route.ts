import { NextResponse } from "next/server";
import { apiError, notFound } from "@/lib/api";
import { readCardImage } from "@/lib/card-images";
import { getCard, getDb, mapCard } from "@/lib/db";
import { putBlob } from "@/lib/storage";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!getCard(id)) return notFound("Card not found");
    const form = await request.formData();
    const file = form.get("image");
    if (!file || typeof file === "string") return NextResponse.json({ error: "Image is required" }, { status: 400 });
    const image = await readCardImage(file);
    const stored = putBlob(image.data, image.mimeType);
    getDb().prepare("UPDATE cards SET image_blob_hash = ?, image_filename = ?, updated_at = ? WHERE id = ?")
      .run(stored.hash, image.filename, new Date().toISOString(), id);
    const row = getDb().prepare("SELECT * FROM cards WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json(mapCard(row));
  } catch (error) {
    return apiError(error, 400);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!getCard(id)) return notFound("Card not found");
  getDb().prepare("UPDATE cards SET image_blob_hash = NULL, image_filename = NULL, updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
  const row = getDb().prepare("SELECT * FROM cards WHERE id = ?").get(id) as Record<string, unknown>;
  return NextResponse.json(mapCard(row));
}
