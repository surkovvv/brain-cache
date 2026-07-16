import { describe, expect, it } from "vitest";
import { ankiCardGuid, ankiDeckName, ankiHtmlText, ankiMediaFilename } from "@/lib/anki-export";

describe("Anki export", () => {
  it("creates stable, compact GUIDs from Margin card ids", () => {
    const id = "94a7d20a-54aa-44c6-a7ac-55dc6da77372";
    expect(ankiCardGuid(id)).toBe(ankiCardGuid(id));
    expect(ankiCardGuid(id)).toHaveLength(10);
    expect(ankiCardGuid(`${id}-different`)).not.toBe(ankiCardGuid(id));
  });

  it("escapes card text while preserving line breaks", () => {
    expect(ankiHtmlText("<memory>\nA & B")).toBe("&lt;memory&gt;<br>A &amp; B");
    expect(ankiHtmlText(`safe\u001Ftext`)).toBe("safetext");
  });

  it("uses content hashes for collision-safe media names", () => {
    expect(ankiMediaFilename("a".repeat(64), "image/png")).toBe(`margin-${"a".repeat(20)}.png`);
    expect(ankiMediaFilename("b".repeat(64), "image/jpeg")).toBe(`margin-${"b".repeat(20)}.jpg`);
  });

  it("creates a stable child deck for each source", () => {
    expect(ankiDeckName({ id: "abcdef12-3456", title: "Memory::Notes", type: "html", author: null }))
      .toBe("Memory — Notes");
  });
});
