"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CardRecord, DocumentRecord, HighlightRecord, HighlightSelector, OutlineItem } from "@/lib/types";
import { HtmlReader } from "@/components/reader/HtmlReader";
import { HighlightsPanel } from "@/components/reader/HighlightsPanel";
import { CardComposer, type CardAnchor } from "@/components/reader/CardComposer";

const PdfReader = dynamic(() => import("@/components/reader/PdfReader").then((module) => module.PdfReader), {
  ssr: false,
  loading: () => <div className="reader-loading"><span className="spinner" /> Opening PDF…</div>,
});

const PANELS_STORAGE_KEY = "margin.reader.panels";

type PanelVisibility = {
  contents: boolean;
  highlights: boolean;
};

export function ReaderWorkspace({ documentId, cardId }: { documentId: string; cardId?: string }) {
  const [document, setDocument] = useState<DocumentRecord | null>(null);
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pdfPages, setPdfPages] = useState(0);
  const [error, setError] = useState("");
  const [cardAnchor, setCardAnchor] = useState<CardAnchor | null>(null);
  const [locatedCard, setLocatedCard] = useState<CardRecord | null>(null);
  const [cardNotice, setCardNotice] = useState(false);
  const [panelVisibility, setPanelVisibility] = useState<PanelVisibility>({ contents: true, highlights: true });
  const [toolbarTarget, setToolbarTarget] = useState<HTMLDivElement | null>(null);
  const pdfScrollRef = useRef<((highlight: HighlightRecord) => void) | null>(null);
  const pdfPageScrollRef = useRef<((pageNumber: number) => void) | null>(null);

  const refreshDocument = useCallback(async () => {
    const response = await fetch(`/api/documents/${documentId}`, { cache: "no-store" });
    if (!response.ok) { setError("Document not found."); return; }
    setDocument(await response.json());
  }, [documentId]);

  const refreshHighlights = useCallback(async () => {
    const response = await fetch(`/api/highlights?documentId=${documentId}`, { cache: "no-store" });
    if (response.ok) setHighlights(await response.json());
  }, [documentId]);

  useEffect(() => { void Promise.all([refreshDocument(), refreshHighlights()]); }, [refreshDocument, refreshHighlights]);
  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(PANELS_STORAGE_KEY) || "null") as Partial<PanelVisibility> | null;
      if (stored && typeof stored.contents === "boolean" && typeof stored.highlights === "boolean") {
        setPanelVisibility({ contents: stored.contents, highlights: stored.highlights });
      }
    } catch {
      // Keep the default layout when stored preferences cannot be read.
    }
  }, []);
  useEffect(() => {
    if (!cardId) return;
    fetch(`/api/cards/${cardId}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((card: CardRecord) => { if (card.documentId === documentId) setLocatedCard(card); })
      .catch(() => undefined);
  }, [cardId, documentId]);

  const outline = useMemo<OutlineItem[]>(() => {
    if (document?.type !== "pdf" || !pdfPages) return document?.outline || [];
    if (document.outline.length) return document.outline;
    return Array.from({ length: pdfPages }, (_, index) => ({ id: `pageContainer${index + 1}`, label: `Page ${index + 1}`, level: 1, pageNumber: index + 1 }));
  }, [document, pdfPages]);

  async function createHighlight(quotedText: string, selector: HighlightSelector) {
    const response = await fetch("/api/highlights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId, quotedText, selector, thesis: "", thought: "", application: "", concepts: [] }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Highlight could not be saved.");
    setHighlights((current) => [...current, result]);
    setActiveId(result.id);
    return result as HighlightRecord;
  }

  function activate(highlight: HighlightRecord) {
    setActiveId(highlight.id);
    if (document?.type === "pdf") pdfScrollRef.current?.(highlight);
  }

  function setPanelVisible(panel: keyof PanelVisibility, visible: boolean) {
    setPanelVisibility((current) => {
      const next = { ...current, [panel]: visible };
      try { window.localStorage.setItem(PANELS_STORAGE_KEY, JSON.stringify(next)); } catch { /* Preferences are optional. */ }
      return next;
    });
  }

  if (error) return <main className="not-found"><h1>{error}</h1><Link href="/">Return to library</Link></main>;
  if (!document) return <main className="reader-loading"><span className="spinner" /> Preparing reader…</main>;
  if (document.status !== "ready" && document.status !== "ready_with_warnings") {
    return <main className="not-found"><h1>{document.status === "failed" ? "Import failed" : "Still importing…"}</h1><p>{document.error}</p><Link href="/">Return to library</Link></main>;
  }

  return (
    <main className="reader-page">
      <header className="reader-titlebar">
        <Link href="/" className="reader-brand" aria-label="Margin library"><span className="brand-mark">M</span></Link>
        <div className="reader-document-meta"><h1>{document.title}</h1><p>{document.author || document.siteName || document.type?.toUpperCase()}</p></div>
        <a className="reader-original" href={document.sourceUrl} target="_blank" rel="noreferrer">Original ↗</a>
        <div className="reader-titlebar-spacer" />
        <nav className="reader-nav" aria-label="Primary navigation">
          <Link href="/">Library</Link>
          <Link href="/concepts">Concepts</Link>
          <Link href="/cards">Cards</Link>
        </nav>
        <div className="reader-toolbar-slot" ref={setToolbarTarget} />
      </header>
      {document.warnings.length > 0 && <details className="warning-bar"><summary>Snapshot has {document.warnings.length} warning{document.warnings.length === 1 ? "" : "s"}</summary><ul>{document.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>}
      <div className={`reader-grid${panelVisibility.contents ? "" : " contents-hidden"}${panelVisibility.highlights ? "" : " highlights-hidden"}`}>
        <aside className="outline-panel">
          <div className="outline-panel-header">
            <p className="panel-label">CONTENTS</p>
            <button className="panel-toggle" type="button" aria-label="Hide contents" title="Hide contents" onClick={() => setPanelVisible("contents", false)}>←</button>
          </div>
          <nav>
            {outline.length ? outline.map((item) => (
              <a
                key={item.id}
                href={`#${item.pageNumber ? `pageContainer${item.pageNumber}` : item.id}`}
                style={{ paddingLeft: `${12 + Math.max(0, item.level - 1) * 12}px` }}
                onClick={(event) => {
                  if (document.type !== "pdf" || !item.pageNumber || !pdfPageScrollRef.current) return;
                  event.preventDefault();
                  pdfPageScrollRef.current(item.pageNumber);
                  window.history.replaceState(null, "", `#pageContainer${item.pageNumber}`);
                }}
              >{item.label}</a>
            )) : <span className="panel-empty">No outline found</span>}
          </nav>
        </aside>
        <section className="reading-stage">
          {!panelVisibility.contents && <button className="panel-restore panel-restore-contents" type="button" aria-label="Show contents" title="Show contents" onClick={() => setPanelVisible("contents", true)}>→</button>}
          {!panelVisibility.highlights && <button className="panel-restore panel-restore-highlights" type="button" aria-label="Show highlights" title="Show highlights" onClick={() => setPanelVisible("highlights", true)}>←</button>}
          {document.type === "html" ? (
            <HtmlReader
              document={document}
              highlights={highlights}
              activeId={activeId}
              onActivate={(id) => setActiveId(id)}
              onCreate={createHighlight}
              onCreateCard={(quotedText, selector) => setCardAnchor({ quotedText, selector })}
              locatedCard={locatedCard}
              toolbarTarget={toolbarTarget}
            />
          ) : (
            <PdfReader
              document={document}
              highlights={highlights}
              activeId={activeId}
              onActivate={(id) => setActiveId(id)}
              onCreate={createHighlight}
              onCreateCard={(quotedText, selector) => setCardAnchor({ quotedText, selector })}
              locatedCard={locatedCard}
              onPageCount={setPdfPages}
              registerScroll={(callback) => { pdfScrollRef.current = callback; }}
              registerPageScroll={(callback) => { pdfPageScrollRef.current = callback; }}
              toolbarTarget={toolbarTarget}
            />
          )}
        </section>
        <HighlightsPanel
          highlights={highlights}
          activeId={activeId}
          onActivate={activate}
          onChange={(updated) => setHighlights((items) => items.map((item) => item.id === updated.id ? updated : item))}
          onDelete={(id) => { setHighlights((items) => items.filter((item) => item.id !== id)); setActiveId(null); }}
          onClose={() => setPanelVisible("highlights", false)}
        />
      </div>
      {cardNotice && <div className="card-created-notice" role="status">Card created</div>}
      {cardAnchor && <CardComposer
        documentId={documentId}
        anchor={cardAnchor}
        onClose={() => setCardAnchor(null)}
        onCreated={(card) => {
          setLocatedCard(card);
          setCardAnchor(null);
          setCardNotice(true);
          window.setTimeout(() => setCardNotice(false), 2200);
        }}
      />}
    </main>
  );
}
