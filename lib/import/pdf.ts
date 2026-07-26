import type { PDFDocumentProxy } from "pdfjs-dist";
import { inferPdfOutline, type PdfTextPage } from "@/lib/import/pdf-outline";
import type { OutlineItem } from "@/lib/types";

interface PdfOutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items: PdfOutlineNode[];
}

function cleanMetadataText(value: unknown): string | null {
  if (Array.isArray(value)) return value.map(cleanMetadataText).filter(Boolean).join(", ") || null;
  if (typeof value !== "string") return null;
  return value.replace(/\s+/g, " ").trim() || null;
}

async function destinationPage(pdf: PDFDocumentProxy, destination: PdfOutlineNode["dest"]) {
  if (!destination) return undefined;
  try {
    const explicit = typeof destination === "string" ? await pdf.getDestination(destination) : destination;
    const target = explicit?.[0];
    if (typeof target === "number") return target + 1;
    if (target && typeof target === "object") return (await pdf.getPageIndex(target as { num: number; gen: number })) + 1;
  } catch {
    // A malformed bookmark should not make an otherwise valid PDF fail to import.
  }
  return undefined;
}

async function flattenOutline(
  pdf: PDFDocumentProxy,
  nodes: PdfOutlineNode[],
  level = 1,
  parentPath: number[] = [],
): Promise<OutlineItem[]> {
  const result: OutlineItem[] = [];
  for (const [index, node] of nodes.entries()) {
    const path = [...parentPath, index];
    const label = cleanMetadataText(node.title);
    const pageNumber = await destinationPage(pdf, node.dest);
    if (label && pageNumber) {
      result.push({ id: `pdf-outline-${path.join("-")}`, label, level, pageNumber });
    }
    if (node.items?.length) result.push(...await flattenOutline(pdf, node.items, level + 1, path));
  }
  return result;
}

async function inferredOutline(pdf: PDFDocumentProxy) {
  const pages: PdfTextPage[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    try {
      const [content, viewport] = await Promise.all([
        page.getTextContent(),
        Promise.resolve(page.getViewport({ scale: 1 })),
      ]);
      const runs = content.items.flatMap((item) => {
        if (!("str" in item) || !item.str.trim()) return [];
        const fontSize = Math.hypot(item.transform[2], item.transform[3]) || item.height;
        return [{
          text: item.str,
          x: item.transform[4],
          y: item.transform[5],
          fontSize,
          fontName: item.fontName,
        }];
      });
      pages.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        runs,
      });
    } finally {
      page.cleanup();
    }
  }
  return inferPdfOutline(pages);
}

export async function extractPdfDocument(data: Uint8Array) {
  const [{ getDocument }, pdfjsWorker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ]);
  (globalThis as typeof globalThis & { pdfjsWorker?: typeof pdfjsWorker }).pdfjsWorker = pdfjsWorker;
  const loadingTask = getDocument({ data: new Uint8Array(data), useSystemFonts: true });
  const pdf = await loadingTask.promise;
  try {
    const [{ info, metadata }, rawOutline] = await Promise.all([pdf.getMetadata(), pdf.getOutline()]);
    const dictionary = info as Record<string, unknown>;
    const title = cleanMetadataText(metadata?.get("dc:title")) || cleanMetadataText(dictionary.Title);
    const author = cleanMetadataText(metadata?.get("dc:creator")) || cleanMetadataText(dictionary.Author);
    const bookmarkOutline = await flattenOutline(pdf, (rawOutline || []) as PdfOutlineNode[]);
    const outline = bookmarkOutline.length ? bookmarkOutline : await inferredOutline(pdf);
    return {
      title,
      author,
      outline,
      metadata: {
        pageCount: pdf.numPages,
        pdfTitle: title,
        pdfAuthor: author,
        outlineSource: bookmarkOutline.length ? "bookmarks" : outline.length ? "text-headings" : "none",
      },
    };
  } finally {
    await pdf.destroy();
  }
}
