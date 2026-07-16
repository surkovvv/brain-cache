import { afterEach, describe, expect, it, vi } from "vitest";
import { syncCardsToAnki } from "@/lib/anki-connect";
import type { CardListItem } from "@/lib/types";

const card: CardListItem = {
  id: "94a7d20a-54aa-44c6-a7ac-55dc6da77372",
  documentId: "abcdef12-3456-7890-abcd-ef1234567890",
  quotedText: "Working memory is limited.",
  selector: {
    kind: "html",
    startBlockId: "block-1",
    startOffset: 0,
    endBlockId: "block-1",
    endOffset: 26,
    exact: "Working memory is limited.",
    prefix: "",
    suffix: "",
  },
  question: "What is limited?",
  answer: "Working memory.",
  image: null,
  createdAt: "2026-07-16T00:00:00.000Z",
  updatedAt: "2026-07-16T00:00:00.000Z",
  document: { id: "abcdef12-3456-7890-abcd-ef1234567890", title: "Memory", type: "html", author: null },
};

afterEach(() => vi.unstubAllGlobals());

describe("AnkiConnect sync", () => {
  it("creates the model, source deck, note, and opens Anki's deck browser", async () => {
    const actions: Array<{ action: string; params?: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const request = JSON.parse(String(init.body)) as { action: string; params?: Record<string, unknown> };
      actions.push(request);
      const results: Record<string, unknown> = {
        version: 5,
        modelNames: [],
        createModel: 123,
        createDeck: 456,
        findNotes: [],
        addNote: 789,
        guiDeckBrowser: null,
      };
      return Response.json({ result: results[request.action], error: null });
    }));

    await expect(syncCardsToAnki([card])).resolves.toEqual({
      created: 1,
      updated: 0,
      decks: ["Memory"],
    });
    expect(actions.map(({ action }) => action)).toEqual([
      "version",
      "modelNames",
      "createModel",
      "createDeck",
      "findNotes",
      "addNote",
      "guiDeckBrowser",
    ]);
    expect(actions.find(({ action }) => action === "addNote")?.params).toMatchObject({
      note: {
        deckName: "Memory",
        modelName: "Margin Card",
        fields: { MarginID: card.id, Question: card.question },
      },
    });
  });
});
