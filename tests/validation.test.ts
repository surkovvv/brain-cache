import { describe, expect, it } from "vitest";
import { createCardSchema, createHighlightSchema, selectorSchema } from "@/lib/validation";

describe("annotation selectors", () => {
  it("accepts HTML quote selectors", () => {
    const selector = { kind: "html" as const, startBlockId: "block-1", startOffset: 2, endBlockId: "block-2", endOffset: 5, exact: "useful quote", prefix: "a ", suffix: " here" };
    expect(selectorSchema.parse(selector)).toEqual(selector);
    expect(createHighlightSchema.parse({ documentId: crypto.randomUUID(), quotedText: "useful quote", selector }).concepts).toEqual([]);
  });

  it("accepts one-page PDF geometry and rejects blank text", () => {
    const rect = { x1: 1, y1: 2, x2: 3, y2: 4, width: 100, height: 200, pageNumber: 2 };
    const parsed = selectorSchema.parse({ kind: "pdf", pageNumber: 2, boundingRect: rect, rects: [rect], exact: "paper quote" });
    expect(parsed.kind === "pdf" && parsed.pageNumber).toBe(2);
    expect(() => createHighlightSchema.parse({ documentId: crypto.randomUUID(), quotedText: "   ", selector: { kind: "html", startBlockId: "x", startOffset: 0, endBlockId: "x", endOffset: 3, exact: "   ", prefix: "", suffix: "" } })).toThrow();
  });

  it("requires a question and answer while preserving source context", () => {
    const selector = { kind: "html" as const, startBlockId: "block-1", startOffset: 0, endBlockId: "block-1", endOffset: 12, exact: "source quote", prefix: "", suffix: "" };
    const card = createCardSchema.parse({ documentId: crypto.randomUUID(), quotedText: "source quote", selector, question: "Why?", answer: "Because." });
    expect(card.answer).toBe("Because.");
    expect(() => createCardSchema.parse({ ...card, question: " " })).toThrow();
  });
});
