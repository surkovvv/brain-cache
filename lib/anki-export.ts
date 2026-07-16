import crypto from "node:crypto";
import fs from "node:fs";
import { Deck, Model, Note, Package } from "ankipack";
import initSqlJs from "sql.js/dist/sql-asm.js";
import type { CardListItem } from "@/lib/types";
import { getBlob } from "@/lib/storage";

const modelId = 1_760_000_000_102;
export const marginModelName = "Margin Card";
export const marginFieldNames = ["MarginID", "Question", "Answer", "Image", "Source", "Context"] as const;

export const marginQuestionFormat = `
  <div class="question">{{Question}}</div>
  {{#Image}}<div class="card-image">{{Image}}</div>{{/Image}}
`;

export const marginAnswerFormat = `
  {{FrontSide}}
  <hr id="answer">
  <div class="answer">{{Answer}}</div>
  {{#Context}}
    <details class="context">
      <summary>Source context</summary>
      <blockquote>{{Context}}</blockquote>
    </details>
  {{/Context}}
  {{#Source}}<div class="source">{{Source}}</div>{{/Source}}
`;

export const marginCardCss = `
  .card {
    max-width: 760px;
    margin: 0 auto;
    padding: 28px;
    color: #27241f;
    background: #fbfaf6;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 22px;
    line-height: 1.45;
    text-align: left;
  }
  .question { font-size: 1.12em; font-weight: 600; }
  #answer { margin: 28px 0; border: 0; border-top: 1px solid #d7d1c4; }
  .answer { font-size: 1.05em; }
  .card-image { margin-top: 22px; text-align: center; }
  .card-image img { max-width: 100%; max-height: 520px; object-fit: contain; }
  .context { margin-top: 28px; color: #666057; font-size: .72em; }
  .context summary { cursor: pointer; font-family: Arial, sans-serif; }
  .context blockquote { margin: 12px 0 0; padding-left: 14px; border-left: 3px solid #8daa99; }
  .source { margin-top: 24px; color: #777168; font-family: Arial, sans-serif; font-size: .58em; }
`;

const imageExtensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export function ankiCardGuid(cardId: string) {
  return crypto.createHash("sha256").update(`margin-card:${cardId}`).digest("base64url").slice(0, 10);
}

export function ankiHtmlText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replace(/\r?\n/g, "<br>");
}

export function ankiMediaFilename(hash: string, mimeType: string) {
  const extension = imageExtensions[mimeType] || "bin";
  return `margin-${hash.slice(0, 20)}.${extension}`;
}

export function ankiDeckName(document: CardListItem["document"]) {
  return document.title
    .replaceAll("::", " — ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || "Untitled source";
}

function ankiDeckId(documentId: string) {
  const digest = crypto.createHash("sha256").update(`margin-deck:${documentId}`).digest();
  const suffix = digest.readUIntBE(0, 5) % 100_000_000_000;
  return 1_800_000_000_000 + suffix;
}

export function sourceField(card: CardListItem) {
  const author = card.document.author ? ` · ${card.document.author}` : "";
  return ankiHtmlText(`${card.document.title}${author}`);
}

export function ankiCardFields(card: CardListItem, imageField = "") {
  return {
    MarginID: card.id,
    Question: ankiHtmlText(card.question),
    Answer: ankiHtmlText(card.answer),
    Image: imageField,
    Source: sourceField(card),
    Context: ankiHtmlText(card.quotedText),
  };
}

export function createMarginModel() {
  return new Model({
    id: modelId,
    name: marginModelName,
    sortFieldIndex: 1,
    fields: marginFieldNames.map((name) => ({ name })),
    templates: [{
      name: "Recall",
      questionFormat: marginQuestionFormat,
      answerFormat: marginAnswerFormat,
    }],
    css: marginCardCss,
  });
}

export async function buildAnkiPackage(cards: CardListItem[]) {
  if (!cards.length) throw new Error("There are no cards to export.");

  const model = createMarginModel();
  const pkg = new Package();
  const decks = new Map<string, Deck>();
  const includedMedia = new Set<string>();

  for (const card of cards) {
    let deck = decks.get(card.documentId);
    if (!deck) {
      deck = new Deck({
        id: ankiDeckId(card.documentId),
        name: ankiDeckName(card.document),
        description: `Cards created from “${ankiHtmlText(card.document.title)}” in Margin.`,
        config: null,
      });
      decks.set(card.documentId, deck);
    }

    let imageField = "";
    if (card.image) {
      const blob = getBlob(card.image.hash);
      if (blob) {
        const filename = ankiMediaFilename(card.image.hash, card.image.mimeType);
        if (!includedMedia.has(filename)) {
          pkg.addMedia(filename, new Uint8Array(fs.readFileSync(blob.path)));
          includedMedia.add(filename);
        }
        imageField = `<img src="${filename}">`;
      }
    }

    const fields = ankiCardFields(card, imageField);
    deck.addNote(new Note({
      model,
      guid: ankiCardGuid(card.id),
      fields: marginFieldNames.map((name) => fields[name]),
      tags: ["margin", card.document.type ? `margin_${card.document.type}` : "margin_source"],
    }));
  }

  for (const deck of decks.values()) pkg.addDeck(deck);
  const SQL = await initSqlJs();
  return pkg.toUint8Array(SQL);
}
