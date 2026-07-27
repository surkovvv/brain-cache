import { describe, expect, it } from "vitest";
import { inferPdfOutline, type PdfTextPage, type PdfTextRun } from "@/lib/import/pdf-outline";

function run(text: string, y: number, fontSize = 9.4, fontName = "Article"): PdfTextRun {
  return { text, x: 43, y, fontSize, fontName };
}

function page(pageNumber: number, runs: PdfTextRun[]): PdfTextPage {
  return { pageNumber, width: 595, height: 842, runs };
}

describe("PDF outline inference", () => {
  it("recovers repeated section and subsection typography", () => {
    const pages = [
      page(1, [
        run("A document title", 780, 21),
        run("Introduction", 370, 13.7),
        run("Ordinary body copy ".repeat(12), 330),
      ]),
      page(2, [
        run("How to Read This Guide", 700, 11.1),
        run("Ordinary body copy ".repeat(12), 660),
      ]),
      page(3, [
        run("Training Compass: Why → What → How", 800, 13.7),
        run("Ordinary body copy ".repeat(12), 760),
      ]),
      page(4, [
        run("Why This Matters", 700, 11.1),
        run("Ordinary body copy ".repeat(12), 660),
      ]),
    ];

    expect(inferPdfOutline(pages)).toEqual([
      expect.objectContaining({ label: "Introduction", level: 1, pageNumber: 1 }),
      expect.objectContaining({ label: "How to Read This Guide", level: 2, pageNumber: 2 }),
      expect.objectContaining({ label: "Training Compass: Why → What → How", level: 1, pageNumber: 3 }),
      expect.objectContaining({ label: "Why This Matters", level: 2, pageNumber: 4 }),
    ]);
  });

  it("ignores one-off cover text, callouts, and diagram labels", () => {
    const pages = [
      page(1, [
        run("A document title", 780, 21),
        run("Introduction", 500, 13.7),
        run("Ordinary body copy ".repeat(10), 450),
      ]),
      page(2, [
        run("TL;DR: This is a callout", 700, 14.1, "Callout"),
        run("Diagram label", 600, 11, "Diagram"),
        run("B = μ B + G", 550, 11.3),
        run("Ordinary body copy ".repeat(10), 450),
      ]),
      page(3, [
        run("Conclusion", 780, 13.7),
        run("O = NewtonSchulz5( B )", 700, 11.3),
        run("Ordinary body copy ".repeat(10), 450),
      ]),
    ];

    expect(inferPdfOutline(pages).map((item) => item.label)).toEqual(["Introduction", "Conclusion"]);
  });
});
