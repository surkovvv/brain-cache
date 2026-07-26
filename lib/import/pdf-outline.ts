import type { OutlineItem } from "@/lib/types";

export interface PdfTextRun {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontName: string;
}

export interface PdfTextPage {
  pageNumber: number;
  width: number;
  height: number;
  runs: PdfTextRun[];
}

interface PdfTextLine {
  pageNumber: number;
  pageWidth: number;
  x: number;
  y: number;
  fontSize: number;
  fontName: string;
  text: string;
}

interface MutableLine {
  pageNumber: number;
  pageWidth: number;
  x: number;
  y: number;
  runs: PdfTextRun[];
}

function cleanText(value: string) {
  return value
    .replace(/\s+([’'])\s*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function roundedSize(value: number) {
  return Math.round(value * 10) / 10;
}

function dominantValue<T>(values: Array<{ value: T; weight: number }>) {
  const totals = new Map<T, number>();
  for (const { value, weight } of values) totals.set(value, (totals.get(value) || 0) + weight);
  return [...totals.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
}

function joinRuns(runs: PdfTextRun[]) {
  return cleanText(
    [...runs]
      .sort((left, right) => left.x - right.x)
      .map((run) => cleanText(run.text))
      .filter(Boolean)
      .join(" "),
  );
}

function pageLines(page: PdfTextPage): PdfTextLine[] {
  const lines: MutableLine[] = [];
  const runs = page.runs
    .filter((run) => cleanText(run.text) && Number.isFinite(run.y) && Number.isFinite(run.fontSize))
    .sort((left, right) => right.y - left.y || left.x - right.x);

  for (const run of runs) {
    const tolerance = Math.max(1.25, run.fontSize * 0.12);
    const line = lines.find((candidate) => Math.abs(candidate.y - run.y) <= tolerance);
    if (line) {
      line.runs.push(run);
      line.x = Math.min(line.x, run.x);
      continue;
    }
    lines.push({
      pageNumber: page.pageNumber,
      pageWidth: page.width,
      x: run.x,
      y: run.y,
      runs: [run],
    });
  }

  return lines
    .map((line) => {
      const weightedRuns = line.runs.map((run) => ({
        value: run.fontSize,
        weight: Math.max(1, cleanText(run.text).length),
      }));
      const fontSize = dominantValue(weightedRuns) || 0;
      const fontName = dominantValue(
        line.runs.map((run) => ({
          value: run.fontName,
          weight: Math.max(1, cleanText(run.text).length),
        })),
      ) || "";
      return {
        pageNumber: line.pageNumber,
        pageWidth: line.pageWidth,
        x: line.x,
        y: line.y,
        fontSize,
        fontName,
        text: joinRuns(line.runs),
      };
    })
    .sort((left, right) => right.y - left.y || left.x - right.x);
}

function mergeWrappedLines(lines: PdfTextLine[]) {
  const merged: PdfTextLine[] = [];
  for (const line of lines) {
    const previous = merged.at(-1);
    const verticalGap = previous ? previous.y - line.y : Number.POSITIVE_INFINITY;
    const sameStyle = previous
      && previous.pageNumber === line.pageNumber
      && previous.fontName === line.fontName
      && roundedSize(previous.fontSize) === roundedSize(line.fontSize);
    const looksWrapped = sameStyle
      && verticalGap >= line.fontSize * 0.9
      && verticalGap <= line.fontSize * 1.75
      && Math.abs(previous.x - line.x) <= line.pageWidth * 0.08;

    if (looksWrapped) {
      previous.text = cleanText(`${previous.text} ${line.text}`);
      continue;
    }
    merged.push({ ...line });
  }
  return merged;
}

function looksLikeHeading(line: PdfTextLine, bodySize: number) {
  const text = line.text;
  if (line.fontSize < bodySize * 1.14 || line.fontSize > bodySize * 3) return false;
  if (text.length < 3 || text.length > 200) return false;
  if (/^TL;DR\b/i.test(text) || /\.$/.test(text)) return false;
  if (/[=∑∈∝⊙]/u.test(text)) return false;
  if (text.split(/\s+/).length > 24) return false;

  const nonSpace = text.replace(/\s/g, "");
  const letters = text.match(/\p{L}/gu)?.length || 0;
  if (letters < 3 || letters / Math.max(1, nonSpace.length) < 0.45) return false;

  const connectorWords = new Set([
    "a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into",
    "nor", "of", "on", "or", "the", "to", "versus", "vs", "with",
  ]);
  const words = text.match(/\p{L}[\p{L}\p{N}’'.-]*/gu) || [];
  const meaningfulWords = words.filter((word) => !connectorWords.has(word.toLocaleLowerCase()));
  const titleCasedWords = meaningfulWords.filter((word) => {
    const first = word[0];
    return first.toLocaleUpperCase() === first && first.toLocaleLowerCase() !== first;
  });
  if (meaningfulWords.length && titleCasedWords.length / meaningfulWords.length < 0.6) return false;

  return true;
}

function styleKey(line: PdfTextLine) {
  return `${line.fontName}\u0000${roundedSize(line.fontSize)}`;
}

/**
 * Recovers a useful outline from typography when a PDF has no embedded bookmarks.
 * The inference is deliberately conservative: a heading style must repeat on at
 * least two pages (three for long documents), which avoids promoting one-off
 * cover text, formulas, and diagram labels.
 */
export function inferPdfOutline(pages: PdfTextPage[]): OutlineItem[] {
  const lines = pages.flatMap((page) => mergeWrappedLines(pageLines(page)));
  if (!lines.length) return [];

  const bodySize = dominantValue(
    pages.flatMap((page) => page.runs)
      .filter((run) => {
        const size = roundedSize(run.fontSize);
        return cleanText(run.text) && size >= 5 && size <= 30;
      })
      .map((run) => ({
        value: roundedSize(run.fontSize),
        weight: Math.max(1, cleanText(run.text).length),
      })),
  );
  if (!bodySize) return [];

  const candidates = lines.filter((line) => looksLikeHeading(line, bodySize));
  const stylePages = new Map<string, Set<number>>();
  const styleCounts = new Map<string, number>();
  for (const line of candidates) {
    const key = styleKey(line);
    const pageNumbers = stylePages.get(key) || new Set<number>();
    pageNumbers.add(line.pageNumber);
    stylePages.set(key, pageNumbers);
    styleCounts.set(key, (styleCounts.get(key) || 0) + 1);
  }

  const minimumStyleSupport = pages.length >= 20 ? 3 : 2;
  const acceptedStyles = new Set(
    [...stylePages.entries()]
      .filter(([key, pageNumbers]) => (
        pageNumbers.size >= minimumStyleSupport
        && (styleCounts.get(key) || 0) >= minimumStyleSupport
      ))
      .map(([key]) => key),
  );
  const accepted = candidates.filter((line) => acceptedStyles.has(styleKey(line)));
  if (!accepted.length) return [];

  const sizes = [...new Set(accepted.map((line) => roundedSize(line.fontSize)))]
    .sort((left, right) => right - left)
    .slice(0, 3);
  const levels = new Map(sizes.map((size, index) => [size, index + 1]));
  const seenLabels = new Set<string>();

  return accepted.flatMap((line, index) => {
    const level = levels.get(roundedSize(line.fontSize));
    const normalizedLabel = line.text.toLocaleLowerCase();
    if (!level || seenLabels.has(normalizedLabel)) return [];
    seenLabels.add(normalizedLabel);
    return [{
      id: `pdf-inferred-${line.pageNumber}-${index}`,
      label: line.text,
      level,
      pageNumber: line.pageNumber,
    }];
  });
}
