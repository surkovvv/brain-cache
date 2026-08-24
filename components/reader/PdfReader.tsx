"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  PdfHighlighter,
  PdfLoader,
  TextHighlight,
  useHighlightContainerContext,
} from "react-pdf-highlighter-extended";
import type {
  Highlight as ExtendedHighlight,
  PdfHighlighterUtils,
  PdfSelection,
  PdfScaleValue,
  Scaled,
} from "react-pdf-highlighter-extended";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { CardRecord, DocumentRecord, HighlightRecord, HighlightSelector, PdfRect, PdfSelector } from "@/lib/types";

interface ViewerHighlight extends ExtendedHighlight {
  dbId: string;
  anchorKind: "highlight" | "card";
  content: { text: string };
}

function LoadedPdf({ pdfDocument, children, onPageCount }: { pdfDocument: PDFDocumentProxy; children: React.ReactNode; onPageCount: (count: number) => void }) {
  useEffect(() => { onPageCount(pdfDocument.numPages); }, [pdfDocument, onPageCount]);
  return children;
}

function SavedHighlight({ activeId, onActivate }: { activeId: string | null; onActivate: (id: string) => void }) {
  const { highlight, isScrolledTo } = useHighlightContainerContext<ViewerHighlight>();
  const isCard = highlight.anchorKind === "card";
  return (
    <TextHighlight
      highlight={highlight}
      isScrolledTo={isScrolledTo || highlight.dbId === activeId}
      onClick={() => { if (!isCard) onActivate(highlight.dbId); }}
      style={{ background: isCard ? "var(--highlight-card)" : highlight.dbId === activeId ? "var(--highlight-active)" : "var(--highlight-saved)" }}
    />
  );
}

function toScaled(rect: PdfRect, pageNumber: number): Scaled {
  return { ...rect, pageNumber: rect.pageNumber || pageNumber };
}

export function PdfReader({ document: source, highlights, activeId, onActivate, onCreate, onCreateCard, locatedCard, onPageCount, registerScroll, registerPageScroll, toolbarTarget }: {
  document: DocumentRecord;
  highlights: HighlightRecord[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onCreate: (text: string, selector: HighlightSelector) => Promise<HighlightRecord>;
  onCreateCard: (text: string, selector: HighlightSelector) => void;
  locatedCard: CardRecord | null;
  onPageCount: (count: number) => void;
  registerScroll: (callback: (highlight: HighlightRecord) => void) => void;
  registerPageScroll: (callback: (pageNumber: number) => void) => void;
  toolbarTarget: HTMLDivElement | null;
}) {
  const [scale, setScale] = useState<PdfScaleValue>("page-width");
  const [hasSelection, setHasSelection] = useState(false);
  const [saving, setSaving] = useState(false);
  const highlighterUtils = useRef<PdfHighlighterUtils | null>(null);
  const scrollContainer = useRef<HTMLElement | null>(null);
  const progressTimer = useRef<number | null>(null);
  const savingSelection = useRef(false);
  const pendingSelection = useRef<PdfSelection | null>(null);

  function selectorFromSelection(selection: PdfSelection) {
    const text = selection.content.text;
    if (!text?.trim()) return null;
    const pageNumber = selection.position.boundingRect.pageNumber;
    const selector: PdfSelector = {
      kind: "pdf",
      pageNumber,
      boundingRect: selection.position.boundingRect,
      rects: selection.position.rects,
      exact: text,
    };
    return { text, selector };
  }

  function clearSelection() {
    pendingSelection.current = null;
    setHasSelection(false);
    highlighterUtils.current?.setTip(null);
    window.getSelection()?.removeAllRanges();
  }

  async function createHighlightFromSelection() {
    const selected = pendingSelection.current && selectorFromSelection(pendingSelection.current);
    if (!selected || savingSelection.current) return;
    savingSelection.current = true;
    setSaving(true);
    try { await onCreate(selected.text, selected.selector); clearSelection(); }
    catch (error) { console.error("Could not save highlight", error); }
    finally { savingSelection.current = false; setSaving(false); }
  }

  function createCardFromSelection() {
    const selected = pendingSelection.current && selectorFromSelection(pendingSelection.current);
    if (!selected) return;
    onCreateCard(selected.text, selected.selector);
    clearSelection();
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (event.key === "Escape") {
        clearSelection();
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.shiftKey && event.code === "KeyC") {
        event.preventDefault();
        createCardFromSelection();
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.code === "KeyH") {
        event.preventDefault();
        void createHighlightFromSelection();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const viewerHighlights = useMemo<ViewerHighlight[]>(() => {
    const items: ViewerHighlight[] = highlights.filter((item) => item.selector.kind === "pdf").map((item) => {
      const selector = item.selector as PdfSelector;
      return {
        id: item.id,
        dbId: item.id,
        anchorKind: "highlight" as const,
        type: "text" as const,
        content: { text: item.quotedText },
        position: {
          boundingRect: toScaled(selector.boundingRect, selector.pageNumber),
          rects: selector.rects.map((rect) => toScaled(rect, selector.pageNumber)),
        },
      };
    });
    if (locatedCard?.selector.kind === "pdf") {
      const selector = locatedCard.selector;
      items.push({
        id: `card-${locatedCard.id}`,
        dbId: `card-${locatedCard.id}`,
        anchorKind: "card",
        type: "text",
        content: { text: locatedCard.quotedText },
        position: {
          boundingRect: toScaled(selector.boundingRect, selector.pageNumber),
          rects: selector.rects.map((rect) => toScaled(rect, selector.pageNumber)),
        },
      });
    }
    return items;
  }, [highlights, locatedCard]);

  useEffect(() => {
    registerScroll((item) => {
      const mapped = viewerHighlights.find((highlight) => highlight.dbId === item.id);
      if (mapped) highlighterUtils.current?.scrollToHighlight(mapped);
    });
  }, [registerScroll, viewerHighlights]);

  useEffect(() => {
    registerPageScroll((pageNumber) => {
      highlighterUtils.current?.getViewer()?.scrollPageIntoView({ pageNumber });
    });
  }, [registerPageScroll]);

  useEffect(() => {
    if (!activeId) return;
    const selected = viewerHighlights.find((item) => item.dbId === activeId);
    if (selected) highlighterUtils.current?.scrollToHighlight(selected);
  }, [activeId, viewerHighlights]);

  useEffect(() => {
    if (!locatedCard || locatedCard.selector.kind !== "pdf") return;
    const selected = viewerHighlights.find((item) => item.dbId === `card-${locatedCard.id}`);
    if (selected) window.setTimeout(() => highlighterUtils.current?.scrollToHighlight(selected), 120);
  }, [locatedCard, viewerHighlights]);

  function savePdfProgress() {
    if (progressTimer.current) window.clearTimeout(progressTimer.current);
    progressTimer.current = window.setTimeout(() => {
      const pages = [...document.querySelectorAll<HTMLElement>(".pdf-reader-host .page")];
      const host = document.querySelector<HTMLElement>(".pdf-reader-host");
      if (!pages.length || !host) return;
      const hostTop = host.getBoundingClientRect().top;
      const current = pages.reduce((best, page) => Math.abs(page.getBoundingClientRect().top - hostTop) < Math.abs(best.getBoundingClientRect().top - hostTop) ? page : best);
      const pageNumber = Number(current.dataset.pageNumber || current.id.replace("pageContainer", "")) || 1;
      void fetch(`/api/documents/${source.id}/progress`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locator: { kind: "pdf", pageNumber }, percentage: Math.max(0, (pageNumber - 1) / Math.max(1, pages.length)) }),
      });
    }, 500);
  }

  useEffect(() => () => {
    scrollContainer.current?.removeEventListener("scroll", savePdfProgress);
    if (progressTimer.current) window.clearTimeout(progressTimer.current);
  }, []);

  return (
    <div className="pdf-reader-shell">
      {toolbarTarget && createPortal(<div className="reader-tools pdf-tools">{saving && <span className="pdf-auto-highlight-status">Highlighting…</span>}<button className="highlight-mode-control" disabled={!hasSelection || saving} title="Highlight selection (H)" onMouseDown={(event) => event.preventDefault()} onClick={() => void createHighlightFromSelection()}><span aria-hidden="true">⌁</span><span className="reader-action-label"> Highlight</span></button><button className="card-selection-control" disabled={!hasSelection} title="Create card from selection (Shift+C)" onMouseDown={(event) => event.preventDefault()} onClick={createCardFromSelection}><span aria-hidden="true">＋</span><span className="reader-action-label"> Card</span><kbd>⇧C</kbd></button><button aria-label="Zoom out" onClick={() => setScale(.9)}>−</button><button onClick={() => setScale("page-width")}>Fit</button><button aria-label="Zoom in" onClick={() => setScale(1.35)}>+</button></div>, toolbarTarget)}
      <div className="pdf-reader-host">
        <PdfLoader
          document={`/api/documents/${source.id}/content`}
          workerSrc="/pdf.worker.mjs"
          beforeLoad={() => <div className="reader-loading"><span className="spinner" /> Rendering PDF…</div>}
          errorMessage={() => <div className="reader-loading">This PDF could not be rendered.</div>}
        >
          {(pdfDocument) => (
            <LoadedPdf pdfDocument={pdfDocument} onPageCount={onPageCount}>
              <PdfHighlighter
                pdfDocument={pdfDocument}
                pdfScaleValue={scale}
                enableAreaSelection={() => false}
                highlights={viewerHighlights}
                onSelection={(selection) => { pendingSelection.current = selection; setHasSelection(Boolean(selection.content.text?.trim())); }}
                onScrollAway={savePdfProgress}
                utilsRef={(utils) => {
                  highlighterUtils.current = utils;
                  const container = utils.getViewer()?.container as HTMLElement | undefined;
                  if (scrollContainer.current !== container) {
                    scrollContainer.current?.removeEventListener("scroll", savePdfProgress);
                    scrollContainer.current = container || null;
                    scrollContainer.current?.addEventListener("scroll", savePdfProgress, { passive: true });
                  }
                  const page = Number(source.progress?.locator.pageNumber || 1);
                  if (page > 1 && !locatedCard) window.setTimeout(() => utils.getViewer()?.scrollPageIntoView({ pageNumber: page }), 350);
                }}
              >
                <SavedHighlight activeId={activeId} onActivate={onActivate} />
              </PdfHighlighter>
            </LoadedPdf>
          )}
        </PdfLoader>
      </div>
    </div>
  );
}
