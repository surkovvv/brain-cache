import { z } from "zod";

const pdfRect = z.object({
  x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number(), width: z.number(), height: z.number(), pageNumber: z.number().optional(),
});

export const selectorSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("html"),
    startBlockId: z.string().min(1),
    startOffset: z.number().int().nonnegative(),
    endBlockId: z.string().min(1),
    endOffset: z.number().int().nonnegative(),
    exact: z.string().min(1),
    prefix: z.string(),
    suffix: z.string(),
  }),
  z.object({
    kind: z.literal("pdf"),
    pageNumber: z.number().int().positive(),
    boundingRect: pdfRect,
    rects: z.array(pdfRect).min(1),
    exact: z.string().min(1),
  }),
]);

export const createHighlightSchema = z.object({
  documentId: z.string().uuid(),
  quotedText: z.string().min(1).max(20_000).refine((value) => value.trim().length > 0, "Highlight cannot be blank"),
  selector: selectorSchema,
  thesis: z.string().max(50_000).default(""),
  thought: z.string().max(50_000).default(""),
  application: z.string().max(50_000).default(""),
  concepts: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
});

export const updateHighlightSchema = z.object({
  thesis: z.string().max(50_000).optional(),
  thought: z.string().max(50_000).optional(),
  application: z.string().max(50_000).optional(),
  concepts: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
});

export const createCardSchema = z.object({
  documentId: z.string().uuid(),
  quotedText: z.string().min(1).max(20_000).refine((value) => value.trim().length > 0, "Card context cannot be blank"),
  selector: selectorSchema,
  question: z.string().trim().min(1).max(10_000),
  answer: z.string().trim().min(1).max(20_000),
});

export const updateCardSchema = z.object({
  question: z.string().trim().min(1).max(10_000).optional(),
  answer: z.string().trim().min(1).max(20_000).optional(),
});
