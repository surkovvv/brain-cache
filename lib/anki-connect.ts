import fs from "node:fs";
import {
  ankiCardFields,
  ankiDeckName,
  ankiMediaFilename,
  marginAnswerFormat,
  marginCardCss,
  marginFieldNames,
  marginModelName,
  marginQuestionFormat,
} from "@/lib/anki-export";
import { config } from "@/lib/config";
import { getBlob } from "@/lib/storage";
import type { CardListItem } from "@/lib/types";

interface AnkiConnectResponse<T> {
  result: T;
  error: string | null;
}

export class AnkiConnectUnavailableError extends Error {}

export async function invokeAnkiConnect<T>(action: string, params?: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch("http://127.0.0.1:8765", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        version: 5,
        ...(params ? { params } : {}),
        ...(config.ankiConnectKey ? { key: config.ankiConnectKey } : {}),
      }),
      signal: AbortSignal.timeout(4_000),
      cache: "no-store",
    });
  } catch {
    throw new AnkiConnectUnavailableError(
      "AnkiConnect is unavailable. Open Anki, install add-on 2055492159, and restart Anki.",
    );
  }
  if (!response.ok) throw new Error(`AnkiConnect returned HTTP ${response.status}.`);
  const payload = await response.json() as AnkiConnectResponse<T>;
  if (payload.error) throw new Error(payload.error);
  return payload.result;
}

async function ensureMarginModel() {
  const models = await invokeAnkiConnect<string[]>("modelNames");
  if (!models.includes(marginModelName)) {
    await invokeAnkiConnect("createModel", {
      modelName: marginModelName,
      inOrderFields: [...marginFieldNames],
      css: marginCardCss,
      isCloze: false,
      cardTemplates: [{
        Name: "Recall",
        Front: marginQuestionFormat,
        Back: marginAnswerFormat,
      }],
    });
    return;
  }
  const fields = await invokeAnkiConnect<string[]>("modelFieldNames", { modelName: marginModelName });
  if (fields.join("\u001F") !== marginFieldNames.join("\u001F")) {
    throw new Error(
      `The existing “${marginModelName}” note type has incompatible fields. Rename or remove it in Anki and try again.`,
    );
  }
}

function imageFieldForCard(card: CardListItem) {
  if (!card.image) return { field: "", media: null };
  const blob = getBlob(card.image.hash);
  if (!blob) return { field: "", media: null };
  const filename = ankiMediaFilename(card.image.hash, card.image.mimeType);
  return {
    field: `<img src="${filename}">`,
    media: { filename, data: fs.readFileSync(blob.path).toString("base64") },
  };
}

export async function syncCardsToAnki(cards: CardListItem[]) {
  if (!cards.length) throw new Error("There are no cards to send.");
  await invokeAnkiConnect<number>("version");
  await ensureMarginModel();

  const deckNames = [...new Set(cards.map((card) => ankiDeckName(card.document)))];
  for (const deckName of deckNames) await invokeAnkiConnect("createDeck", { deck: deckName });

  const uploadedMedia = new Set<string>();
  let created = 0;
  let updated = 0;

  for (const card of cards) {
    const image = imageFieldForCard(card);
    if (image.media && !uploadedMedia.has(image.media.filename)) {
      await invokeAnkiConnect("storeMediaFile", image.media);
      uploadedMedia.add(image.media.filename);
    }

    const fields = ankiCardFields(card, image.field);
    const existing = await invokeAnkiConnect<number[]>("findNotes", {
      query: `note:"${marginModelName}" MarginID:${card.id}`,
    });
    const deckName = ankiDeckName(card.document);
    if (existing.length) {
      const noteId = existing[0];
      await invokeAnkiConnect("updateNoteFields", { note: { id: noteId, fields } });
      const cardIds = await invokeAnkiConnect<number[]>("findCards", { query: `nid:${noteId}` });
      if (cardIds.length) await invokeAnkiConnect("changeDeck", { cards: cardIds, deck: deckName });
      updated++;
    } else {
      const noteId = await invokeAnkiConnect<number | null>("addNote", {
        note: {
          deckName,
          modelName: marginModelName,
          fields,
          tags: ["margin", card.document.type ? `margin_${card.document.type}` : "margin_source"],
          options: { allowDuplicate: false },
        },
      });
      if (!noteId) throw new Error(`Anki could not create the card “${card.question}”.`);
      created++;
    }
  }

  await invokeAnkiConnect("guiDeckBrowser");
  return { created, updated, decks: deckNames };
}
