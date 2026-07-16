import { NextResponse } from "next/server";
import { AnkiConnectUnavailableError, syncCardsToAnki } from "@/lib/anki-connect";
import { apiError } from "@/lib/api";
import { listCards } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const cards = listCards();
    if (!cards.length) return NextResponse.json({ error: "There are no cards to send." }, { status: 409 });
    return NextResponse.json(await syncCardsToAnki(cards));
  } catch (error) {
    return apiError(error, error instanceof AnkiConnectUnavailableError ? 503 : 500);
  }
}
