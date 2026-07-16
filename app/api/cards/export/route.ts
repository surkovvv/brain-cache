import { NextResponse } from "next/server";
import { buildAnkiPackage } from "@/lib/anki-export";
import { apiError } from "@/lib/api";
import { listCards } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cards = listCards();
    if (!cards.length) return NextResponse.json({ error: "There are no cards to export." }, { status: 409 });
    const deck = await buildAnkiPackage(cards);
    const date = new Date().toISOString().slice(0, 10);
    return new Response(Buffer.from(deck), {
      headers: {
        "Content-Type": "application/vnd.anki",
        "Content-Disposition": `attachment; filename="margin-cards-${date}.apkg"`,
        "Content-Length": String(deck.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
