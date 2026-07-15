export type DocumentType = "pdf" | "html";
export type ImportStatus = "importing" | "ready" | "ready_with_warnings" | "failed";

export interface OutlineItem {
  id: string;
  label: string;
  level: number;
  pageNumber?: number;
}

export interface DocumentRecord {
  id: string;
  sourceUrl: string;
  canonicalUrl: string | null;
  type: DocumentType | null;
  status: ImportStatus;
  title: string;
  author: string | null;
  siteName: string | null;
  publishedAt: string | null;
  rawBlobHash: string | null;
  contentBlobHash: string | null;
  outline: OutlineItem[];
  metadata: Record<string, unknown>;
  warnings: string[];
  error: string | null;
  createdAt: string;
  updatedAt: string;
  progress: ReadingProgress | null;
}

export interface ReadingProgress {
  documentId: string;
  locator: Record<string, unknown>;
  percentage: number;
  updatedAt: string;
}

export interface HtmlSelector {
  kind: "html";
  startBlockId: string;
  startOffset: number;
  endBlockId: string;
  endOffset: number;
  exact: string;
  prefix: string;
  suffix: string;
}

export interface PdfRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  height: number;
  pageNumber?: number;
}

export interface PdfSelector {
  kind: "pdf";
  pageNumber: number;
  boundingRect: PdfRect;
  rects: PdfRect[];
  exact: string;
}

export type HighlightSelector = HtmlSelector | PdfSelector;

export interface ConceptRecord {
  id: string;
  name: string;
  createdAt: string;
}

export interface HighlightRecord {
  id: string;
  documentId: string;
  quotedText: string;
  selector: HighlightSelector;
  thesis: string;
  thought: string;
  application: string;
  concepts: ConceptRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface CardRecord {
  id: string;
  documentId: string;
  quotedText: string;
  selector: HighlightSelector;
  question: string;
  answer: string;
  image: CardImage | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardImage {
  hash: string;
  mimeType: string;
  size: number;
  filename: string | null;
}

export interface CardListItem extends CardRecord {
  document: Pick<DocumentRecord, "id" | "title" | "type" | "author">;
}

export interface ImportJobRecord {
  id: string;
  documentId: string;
  status: ImportStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConceptDetail extends ConceptRecord {
  documents: Array<{
    document: Pick<DocumentRecord, "id" | "title" | "type" | "author">;
    highlights: HighlightRecord[];
  }>;
}
