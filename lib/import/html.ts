import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import sanitizeHtml from "sanitize-html";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { fetchWithLimits } from "@/lib/import/security";
import { putBlob } from "@/lib/storage";
import type { OutlineItem } from "@/lib/types";

const blockSelector = "h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,figure,figcaption,table,details";

const allowedTags = [
  "article", "section", "div", "p", "span", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li",
  "blockquote", "pre", "code", "strong", "b", "em", "i", "u", "s", "mark", "small", "abbr", "cite", "q",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "figure", "figcaption", "img", "picture", "source",
  "a", "sup", "sub", "hr", "br", "details", "summary",
  "math", "mrow", "mi", "mo", "mn", "ms", "mtext", "mfrac", "msqrt", "mroot", "msup", "msub", "msubsup", "semantics", "annotation",
  "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "defs", "clipPath", "use",
];

function sanitizeSnapshot(html: string) {
  return sanitizeHtml(html, {
    allowedTags,
    allowedAttributes: {
      "*": ["id", "class", "title", "data-block-id", "aria-label", "role"],
      a: ["href", "name", "target", "rel"],
      img: ["src", "srcset", "alt", "width", "height", "loading"],
      source: ["src", "srcset", "type", "media"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan", "scope"],
      math: ["display", "xmlns"],
      svg: ["viewBox", "width", "height", "xmlns", "fill", "stroke"],
      g: ["transform", "fill", "stroke", "clip-path"],
      path: ["d", "fill", "stroke", "stroke-width", "transform"],
      rect: ["x", "y", "width", "height", "rx", "fill", "stroke"],
      circle: ["cx", "cy", "r", "fill", "stroke"],
      ellipse: ["cx", "cy", "rx", "ry", "fill", "stroke"],
      line: ["x1", "x2", "y1", "y2", "stroke"],
      polyline: ["points", "fill", "stroke"],
      polygon: ["points", "fill", "stroke"],
      text: ["x", "y", "fill", "transform"],
      tspan: ["x", "y", "dx", "dy"],
      use: ["href", "xlink:href"],
      annotation: ["encoding"],
    },
    allowedSchemes: ["http", "https", "data", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attributes) => ({
        tagName: "a",
        attribs: { ...attributes, target: "_blank", rel: "noopener noreferrer" },
      }),
      img: (_tagName, attributes) => ({
        tagName: "img",
        attribs: { ...attributes, loading: "lazy" },
      }),
    },
    exclusiveFilter(frame) {
      return frame.tag === "img" && !frame.attribs.src;
    },
  });
}

function parseSrcset(value: string) {
  return value.split(",").map((part) => {
    const [url, ...descriptor] = part.trim().split(/\s+/);
    return { url, descriptor: descriptor.join(" ") };
  }).filter((candidate) => candidate.url);
}

async function localizeAsset(documentId: string, assetUrl: string, baseUrl: string, budget: { used: number }) {
  const absolute = new URL(assetUrl, baseUrl).toString();
  if (absolute.startsWith("data:")) return absolute;
  const response = await fetchWithLimits(absolute, config.maxAssetBytes);
  if (budget.used + response.data.byteLength > config.maxDocumentAssetsBytes) throw new Error("Document assets exceed the total size limit.");
  budget.used += response.data.byteLength;
  const mimeType = response.headers.get("content-type")?.split(";")[0] || "application/octet-stream";
  if (!mimeType.startsWith("image/")) throw new Error(`Asset is not an image (${mimeType}).`);
  const blob = putBlob(response.data, mimeType);
  getDb().prepare(`
    INSERT INTO document_assets(document_id, original_url, blob_hash, status, error)
    VALUES (?, ?, ?, 'ready', NULL)
    ON CONFLICT(document_id, original_url) DO UPDATE SET blob_hash = excluded.blob_hash, status = 'ready', error = NULL
  `).run(documentId, absolute, blob.hash);
  return `/api/assets/${blob.hash}`;
}

export interface HtmlImportResult {
  title: string;
  author: string | null;
  siteName: string | null;
  publishedAt: string | null;
  canonicalUrl: string;
  content: Uint8Array;
  outline: OutlineItem[];
  warnings: string[];
  metadata: Record<string, unknown>;
}

export async function extractHtmlDocument(documentId: string, html: string, sourceUrl: string): Promise<HtmlImportResult | null> {
  const sourceDom = new JSDOM(html, { url: sourceUrl });
  const article = new Readability(sourceDom.window.document.cloneNode(true) as Document, { charThreshold: 200 }).parse();
  if (!article || (article.textContent || "").trim().length < 200) return null;

  const articleDom = new JSDOM(`<article>${article.content}</article>`, { url: sourceUrl });
  const doc = articleDom.window.document;
  const warnings: string[] = [];
  const budget = { used: 0 };
  const images = [...doc.querySelectorAll<HTMLImageElement>("img")];
  for (const image of images) {
    const source = image.getAttribute("src") || image.getAttribute("data-src");
    if (!source) continue;
    try {
      image.setAttribute("src", await localizeAsset(documentId, source, sourceUrl, budget));
      image.removeAttribute("data-src");
    } catch (error) {
      const absolute = new URL(source, sourceUrl).toString();
      const message = error instanceof Error ? error.message : "Unknown image error";
      warnings.push(`Could not archive image ${absolute}: ${message}`);
      getDb().prepare(`
        INSERT INTO document_assets(document_id, original_url, blob_hash, status, error)
        VALUES (?, ?, NULL, 'failed', ?)
        ON CONFLICT(document_id, original_url) DO UPDATE SET status = 'failed', error = excluded.error
      `).run(documentId, absolute, message);
      const placeholder = doc.createElement("span");
      placeholder.className = "missing-asset";
      placeholder.textContent = image.alt ? `[Image unavailable: ${image.alt}]` : "[Image unavailable]";
      image.replaceWith(placeholder);
    }
  }

  for (const element of [...doc.querySelectorAll<HTMLElement>("img[srcset], source[srcset]")]) {
    const value = element.getAttribute("srcset");
    if (!value) continue;
    const localized: string[] = [];
    for (const candidate of parseSrcset(value)) {
      try {
        const url = await localizeAsset(documentId, candidate.url, sourceUrl, budget);
        localized.push(`${url}${candidate.descriptor ? ` ${candidate.descriptor}` : ""}`);
      } catch (error) {
        warnings.push(`Could not archive responsive image ${candidate.url}: ${error instanceof Error ? error.message : "Unknown image error"}`);
      }
    }
    if (localized.length) element.setAttribute("srcset", localized.join(", "));
    else element.removeAttribute("srcset");
  }

  for (const sourceElement of [...doc.querySelectorAll<HTMLSourceElement>("picture source[src]")]) {
    const source = sourceElement.getAttribute("src");
    if (!source) continue;
    try {
      sourceElement.setAttribute("src", await localizeAsset(documentId, source, sourceUrl, budget));
    } catch (error) {
      warnings.push(`Could not archive picture source ${source}: ${error instanceof Error ? error.message : "Unknown image error"}`);
      sourceElement.remove();
    }
  }

  let blockNumber = 0;
  const outline: OutlineItem[] = [];
  for (const block of [...doc.querySelectorAll<HTMLElement>(blockSelector)]) {
    const id = `block-${++blockNumber}`;
    block.dataset.blockId = id;
    if (/^H[1-6]$/.test(block.tagName)) {
      block.id = id;
      outline.push({ id, label: block.textContent?.trim() || `Section ${outline.length + 1}`, level: Number(block.tagName.slice(1)) });
    }
  }

  const canonical = sourceDom.window.document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href || sourceUrl;
  const clean = sanitizeSnapshot(doc.querySelector("article")?.innerHTML || article.content || "");
  return {
    title: article.title?.trim() || new URL(sourceUrl).hostname,
    author: article.byline?.trim() || null,
    siteName: article.siteName?.trim() || new URL(sourceUrl).hostname,
    publishedAt: article.publishedTime || null,
    canonicalUrl: canonical,
    content: new TextEncoder().encode(clean),
    outline,
    warnings,
    metadata: { excerpt: article.excerpt, language: article.lang, direction: article.dir, length: article.length },
  };
}
