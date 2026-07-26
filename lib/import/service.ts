import path from "node:path";
import { config } from "@/lib/config";
import { getDb, getDocument, listResumableImports, transaction } from "@/lib/db";
import { renderPublicPage } from "@/lib/import/browser";
import { extractHtmlDocument } from "@/lib/import/html";
import { extractPdfDocument } from "@/lib/import/pdf";
import { fetchWithLimits, normalizeUrl } from "@/lib/import/security";
import { putBlob } from "@/lib/storage";

const activeJobs = new Set<string>();
let resumeStarted = false;

function titleFromUrl(sourceUrl: string) {
  const url = new URL(sourceUrl);
  const filename = decodeURIComponent(path.basename(url.pathname));
  return filename.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ") || url.hostname;
}

function safePdfFilename(value: string) {
  const basename = path.basename(value || "document.pdf").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (basename || "document.pdf").slice(0, 255);
}

function titleFromFilename(filename: string) {
  return filename.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim() || "Local PDF";
}

export function validateLocalPdf(filename: string, data: Uint8Array) {
  if (!data.byteLength) throw new Error("PDF is empty.");
  if (data.byteLength > config.maxPdfBytes) {
    throw new Error(`PDF exceeds the ${Math.round(config.maxPdfBytes / 1024 / 1024)} MiB limit.`);
  }
  if (new TextDecoder("ascii").decode(data.slice(0, 5)) !== "%PDF-") {
    throw new Error("Choose a valid PDF file.");
  }
  return safePdfFilename(filename);
}

function updateFailure(jobId: string, documentId: string, error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown import failure";
  const now = new Date().toISOString();
  transaction((db) => {
    db.prepare("UPDATE documents SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(message, now, documentId);
    db.prepare("UPDATE import_jobs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(message, now, jobId);
  });
}

async function processImport(jobId: string, documentId: string, sourceUrl: string) {
  if (activeJobs.has(jobId)) return;
  activeJobs.add(jobId);
  try {
    let fetched: Awaited<ReturnType<typeof fetchWithLimits>> | null = null;
    let fetchError: unknown = null;
    try {
      fetched = await fetchWithLimits(sourceUrl, config.maxPdfBytes);
    } catch (error) {
      fetchError = error;
    }

    const isPdf = fetched && (
      fetched.headers.get("content-type")?.toLowerCase().includes("application/pdf") ||
      new TextDecoder("ascii").decode(fetched.data.slice(0, 5)) === "%PDF-"
    );

    if (isPdf && fetched) {
      if (fetched.data.byteLength > config.maxPdfBytes) throw new Error("PDF exceeds the configured size limit.");
      const raw = putBlob(fetched.data, "application/pdf");
      const extracted = await extractPdfDocument(fetched.data);
      const now = new Date().toISOString();
      transaction((db) => {
        db.prepare(`
          UPDATE documents SET type = 'pdf', status = 'ready', title = ?, author = ?, canonical_url = ?,
            raw_blob_hash = ?, content_blob_hash = ?, outline_json = ?, metadata_json = ?,
            warnings_json = '[]', error = NULL, updated_at = ?
          WHERE id = ?
        `).run(
          extracted.title || titleFromUrl(fetched.url), extracted.author, fetched.url, raw.hash, raw.hash,
          JSON.stringify(extracted.outline), JSON.stringify({ size: raw.size, ...extracted.metadata }), now, documentId,
        );
        db.prepare("UPDATE import_jobs SET status = 'ready', error = NULL, updated_at = ? WHERE id = ?").run(now, jobId);
      });
      return;
    }

    let html: string | null = null;
    let finalUrl = sourceUrl;
    if (fetched) {
      if (fetched.data.byteLength > config.maxHtmlBytes) throw new Error("HTML exceeds the configured size limit.");
      html = new TextDecoder().decode(fetched.data);
      finalUrl = fetched.url;
      putBlob(fetched.data, fetched.headers.get("content-type")?.split(";")[0] || "text/html");
    }

    let extracted = html ? await extractHtmlDocument(documentId, html, finalUrl) : null;
    let usedBrowserFallback = false;
    if (!extracted) {
      usedBrowserFallback = true;
      const rendered = await renderPublicPage(sourceUrl);
      html = rendered.html;
      finalUrl = rendered.url;
      extracted = await extractHtmlDocument(documentId, html, finalUrl);
    }
    if (!extracted) {
      const reason = fetchError instanceof Error ? ` Initial fetch failed: ${fetchError.message}` : "";
      throw new Error(`No readable article content was found.${reason}`);
    }

    const rawBlob = putBlob(new TextEncoder().encode(html || ""), "text/html");
    const contentBlob = putBlob(extracted.content, "text/html; charset=utf-8");
    const warnings = [...extracted.warnings];
    const status = warnings.length ? "ready_with_warnings" : "ready";
    const now = new Date().toISOString();
    transaction((db) => {
      db.prepare(`
        UPDATE documents SET type = 'html', status = ?, title = ?, author = ?, site_name = ?, published_at = ?,
          canonical_url = ?, raw_blob_hash = ?, content_blob_hash = ?, outline_json = ?, metadata_json = ?,
          warnings_json = ?, error = NULL, updated_at = ? WHERE id = ?
      `).run(
        status, extracted.title, extracted.author, extracted.siteName, extracted.publishedAt, extracted.canonicalUrl,
        rawBlob.hash, contentBlob.hash, JSON.stringify(extracted.outline),
        JSON.stringify({ ...extracted.metadata, browserFallback: usedBrowserFallback }), JSON.stringify(warnings), now, documentId,
      );
      db.prepare("UPDATE import_jobs SET status = ?, error = NULL, updated_at = ? WHERE id = ?").run(status, now, jobId);
    });
  } catch (error) {
    updateFailure(jobId, documentId, error);
  } finally {
    activeJobs.delete(jobId);
  }
}

export function scheduleImport(jobId: string, documentId: string, sourceUrl: string) {
  setTimeout(() => void processImport(jobId, documentId, sourceUrl), 0);
}

export function resumeImports() {
  if (resumeStarted) return;
  resumeStarted = true;
  for (const job of listResumableImports()) {
    const document = getDocument(job.documentId);
    if (document) scheduleImport(job.id, document.id, document.sourceUrl);
  }
}

export function createImport(sourceUrl: string) {
  const normalized = normalizeUrl(sourceUrl);
  const existing = getDb().prepare("SELECT id, status FROM documents WHERE normalized_url = ?").get(normalized) as
    | { id: string; status: string }
    | undefined;
  if (existing && existing.status !== "failed") {
    const job = getDb().prepare("SELECT id FROM import_jobs WHERE document_id = ? ORDER BY created_at DESC LIMIT 1").get(existing.id) as { id: string } | undefined;
    return { documentId: existing.id, importId: job?.id || null, existing: true };
  }

  const documentId = existing?.id || crypto.randomUUID();
  const importId = crypto.randomUUID();
  const now = new Date().toISOString();
  transaction((db) => {
    if (existing) {
      db.prepare("UPDATE documents SET status = 'importing', error = NULL, warnings_json = '[]', updated_at = ? WHERE id = ?").run(now, documentId);
    } else {
      db.prepare(`
        INSERT INTO documents(id, source_url, normalized_url, status, title, created_at, updated_at)
        VALUES (?, ?, ?, 'importing', ?, ?, ?)
      `).run(documentId, sourceUrl.trim(), normalized, titleFromUrl(normalized), now, now);
    }
    db.prepare(`
      INSERT INTO import_jobs(id, document_id, status, error, created_at, updated_at)
      VALUES (?, ?, 'importing', NULL, ?, ?)
    `).run(importId, documentId, now, now);
  });
  scheduleImport(importId, documentId, normalized);
  return { documentId, importId, existing: false };
}

export async function createLocalPdfImport(filename: string, data: Uint8Array) {
  const safeFilename = validateLocalPdf(filename, data);
  const raw = putBlob(data, "application/pdf");
  const normalized = `local-pdf://sha256/${raw.hash}`;
  const sourceUrl = `${normalized}/${encodeURIComponent(safeFilename)}`;
  const existing = getDb().prepare("SELECT id, status FROM documents WHERE normalized_url = ?").get(normalized) as
    | { id: string; status: string }
    | undefined;
  if (existing && existing.status !== "failed") {
    const job = getDb().prepare("SELECT id FROM import_jobs WHERE document_id = ? ORDER BY created_at DESC LIMIT 1").get(existing.id) as
      | { id: string }
      | undefined;
    return { documentId: existing.id, importId: job?.id || null, existing: true };
  }

  const documentId = existing?.id || crypto.randomUUID();
  const importId = crypto.randomUUID();
  const now = new Date().toISOString();
  transaction((db) => {
    if (existing) {
      db.prepare(`
        UPDATE documents SET source_url = ?, normalized_url = ?, type = 'pdf', status = 'importing',
          title = ?, author = NULL, site_name = 'Local PDF', canonical_url = NULL,
          raw_blob_hash = ?, content_blob_hash = ?, outline_json = '[]', metadata_json = '{}',
          warnings_json = '[]', error = NULL, updated_at = ?
        WHERE id = ?
      `).run(sourceUrl, normalized, titleFromFilename(safeFilename), raw.hash, raw.hash, now, documentId);
    } else {
      db.prepare(`
        INSERT INTO documents(
          id, source_url, normalized_url, type, status, title, site_name,
          raw_blob_hash, content_blob_hash, created_at, updated_at
        )
        VALUES (?, ?, ?, 'pdf', 'importing', ?, 'Local PDF', ?, ?, ?, ?)
      `).run(documentId, sourceUrl, normalized, titleFromFilename(safeFilename), raw.hash, raw.hash, now, now);
    }
    db.prepare(`
      INSERT INTO import_jobs(id, document_id, status, error, created_at, updated_at)
      VALUES (?, ?, 'importing', NULL, ?, ?)
    `).run(importId, documentId, now, now);
  });

  try {
    const extracted = await extractPdfDocument(data);
    const completedAt = new Date().toISOString();
    transaction((db) => {
      db.prepare(`
        UPDATE documents SET status = 'ready', title = ?, author = ?, outline_json = ?, metadata_json = ?,
          warnings_json = '[]', error = NULL, updated_at = ?
        WHERE id = ?
      `).run(
        extracted.title || titleFromFilename(safeFilename),
        extracted.author,
        JSON.stringify(extracted.outline),
        JSON.stringify({ size: raw.size, fileName: safeFilename, source: "local", ...extracted.metadata }),
        completedAt,
        documentId,
      );
      db.prepare("UPDATE import_jobs SET status = 'ready', error = NULL, updated_at = ? WHERE id = ?")
        .run(completedAt, importId);
    });
    return { documentId, importId, existing: false };
  } catch (error) {
    updateFailure(importId, documentId, error);
    throw error;
  }
}
