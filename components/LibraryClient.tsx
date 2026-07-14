"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import type { DocumentRecord } from "@/lib/types";

const formatDate = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));

export function LibraryClient() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const response = await fetch("/api/documents", { cache: "no-store" });
    if (response.ok) setDocuments(await response.json());
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!documents.some((document) => document.status === "importing")) return;
    const timer = window.setInterval(() => void refresh(), 1_200);
    return () => window.clearInterval(timer);
  }, [documents, refresh]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Import could not be started.");
      setUrl("");
      await refresh();
      if (result.existing) window.location.href = `/reader/${result.documentId}`;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Import could not be started.");
    } finally {
      setSubmitting(false);
    }
  }

  async function removeDocument(id: string, title: string) {
    if (!window.confirm(`Delete “${title}” and all of its highlights?`)) return;
    await fetch(`/api/documents/${id}`, { method: "DELETE" });
    await refresh();
  }

  return (
    <main className="library-page">
      <section className="library-hero">
        <div>
          <p className="eyebrow">YOUR READING SPACE</p>
          <h1>Read slowly.<br />Keep what matters.</h1>
          <p className="hero-copy">Bring a paper or an essay. Margin keeps the source intact and gives your thoughts somewhere precise to land.</p>
        </div>
        <form className="import-form" onSubmit={submit}>
          <label htmlFor="source-url">Import from URL</label>
          <div className="import-row">
            <input
              id="source-url"
              type="url"
              required
              placeholder="https://arxiv.org/pdf/… or a blog post"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
            <button className="button button-primary" disabled={submitting}>{submitting ? "Adding…" : "Add to Margin"}</button>
          </div>
          <p className="form-hint">Public PDF and HTML pages · snapshots stay local</p>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </section>

      <section className="library-section">
        <div className="section-heading">
          <div><p className="eyebrow">LIBRARY</p><h2>Your sources</h2></div>
          <span>{documents.length} {documents.length === 1 ? "document" : "documents"}</span>
        </div>
        {loading ? (
          <div className="empty-state"><span className="spinner" /> Loading your library…</div>
        ) : documents.length === 0 ? (
          <div className="empty-state empty-library">
            <div className="empty-glyph">Aa</div>
            <h3>Your margin is empty</h3>
            <p>Paste a public paper or blog post above to begin.</p>
          </div>
        ) : (
          <div className="document-grid">
            {documents.map((document) => {
              const progress = Math.round((document.progress?.percentage || 0) * 100);
              const ready = document.status === "ready" || document.status === "ready_with_warnings";
              return (
                <article className="document-card" key={document.id}>
                  <div className={`document-cover ${document.type || "pending"}`}>
                    <span>{document.type === "pdf" ? "PDF" : document.type === "html" ? "WEB" : "…"}</span>
                    <i>{document.title.slice(0, 1).toUpperCase()}</i>
                  </div>
                  <div className="document-info">
                    <div className="document-meta">
                      <span className={`status status-${document.status}`}>{document.status.replaceAll("_", " ")}</span>
                      <span>{formatDate(document.createdAt)}</span>
                    </div>
                    <h3>{document.title}</h3>
                    <p>{document.author || document.siteName || new URL(document.sourceUrl).hostname}</p>
                    {document.status === "failed" ? (
                      <div className="document-error">
                        <p>{document.error}</p>
                        <button className="text-button" onClick={() => { setUrl(document.sourceUrl); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Try again</button>
                      </div>
                    ) : (
                      <div className="progress-row"><div><span style={{ width: `${progress}%` }} /></div><b>{progress}%</b></div>
                    )}
                    <div className="card-actions">
                      {ready ? <Link className="button button-secondary" href={`/reader/${document.id}`}>{progress ? "Continue reading" : "Open reader"}</Link> : <span className="processing"><span className="spinner" /> Processing snapshot</span>}
                      <button className="icon-button" aria-label={`Delete ${document.title}`} onClick={() => removeDocument(document.id, document.title)}>×</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
