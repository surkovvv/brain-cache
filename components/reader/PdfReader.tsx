"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  PdfHighlighter,
  PdfLoader,
  TextHighlight,
  useHighlightContainerContext,
  usePdfHighlighterContext,
} from "react-pdf-highlighter-extended";
import type {
  Highlight as ExtendedHighlight,
  PdfHighlighterUtils,
  PdfScaleValue,
  Scaled,
} from "react-pdf-highlighter-extended";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DocumentRecord, HighlightRecord, HighlightSelector, PdfRect, PdfSelector } from "@/lib/types";

interface ViewerHighlight extends ExtendedHighlight {
  dbId: string;
  content: { text: string };
}

function LoadedPdf({ pdfDocument, children, onPageCount }: { pdfDocument: PDFDocumentProxy; children: React.ReactNode; onPageCount: (count: number) => void }) {
  useEffect(() => { onPageCount(pdfDocument.numPages); }, [pdfDocument, onPageCount]);
  return children;
}

function SavedHighlight({ activeId, onActivate }: { activeId: string | null; onActivate: (id: string) => void }) {
  const { highlight, isScrolledTo } = useHighlightContainerContext<ViewerHighlight>();
  return (
    <TextHighlight
      highlight={highlight}
      isScrolledTo={isScrolledTo || highlight.dbId === activeId}
      onClick={() => onActivate(highlight.dbId)}
      style={{ background: highlight.dbId === activeId ? "#efaa78" : "#f3d887" }}
    />
  );
}

function SelectionAction({ onCreate, savingLock, onComplete }: { onCreate: (text: string, selector: HighlightSelector) => Promise<HighlightRecord>; savingLock: MutableRefObject<boolean>; onComplete: () => void }) {
  const { getCurrentSelection, removeGhostHighlight, setTip } = usePdfHighlighterContext();
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      if (savingLock.current) return;
      const selection = getCurrentSelection();
      const selectedText = selection?.content.text;
      if (!selection || !selectedText?.trim()) return;
      savingLock.current = true;
      try {
        const ghost = selection.makeGhostHighlight();
        const pageNumber = ghost.position.boundingRect.pageNumber;
        const selector: PdfSelector = {
          kind: "pdf",
          pageNumber,
          boundingRect: ghost.position.boundingRect,
          rects: ghost.position.rects,
          exact: selectedText,
        };
        await onCreate(selectedText, selector);
        removeGhostHighlight();
        setTip(null);
        window.getSelection()?.removeAllRanges();
        onComplete();
      } finally { savingLock.current = false; }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [getCurrentSelection, onComplete, onCreate, removeGhostHighlight, savingLock, setTip]);
  return <span className="pdf-auto-highlight-status">Highlighting…</span>;
}

function toScaled(rect: PdfRect, pageNumber: number): Scaled {
  return { ...rect, pageNumber: rect.pageNumber || pageNumber };
}

export function PdfReader({ document: source, highlights, activeId, onActivate, onCreate, onPageCount, registerScroll }: {
  document: DocumentRecord;
  highlights: HighlightRecord[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onCreate: (text: string, selector: HighlightSelector) => Promise<HighlightRecord>;
  onPageCount: (count: number) => void;
  registerScroll: (callback: (highlight: HighlightRecord) => void) => void;
}) {
  const [scale, setScale] = useState<PdfScaleValue>("page-width");
  const [highlightMode, setHighlightMode] = useState(false);
  const highlighterUtils = useRef<PdfHighlighterUtils | null>(null);
  const scrollContainer = useRef<HTMLElement | null>(null);
  const progressTimer = useRef<number | null>(null);
  const savingSelection = useRef(false);
  const oneShotHighlight = useRef(false);

  const finishAutoHighlight = useCallback(() => {
    if (oneShotHighlight.current) {
      oneShotHighlight.current = false;
      setHighlightMode(false);
    }
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      if (event.key === "Escape") {
        oneShotHighlight.current = false;
        setHighlightMode(false);
        window.getSelection()?.removeAllRanges();
        return;
      }
      if (event.metaKey && event.shiftKey && event.key.toLowerCase() === "h") {
        event.preventDefault();
        oneShotHighlight.current = true;
        setHighlightMode(true);
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "h") {
        event.preventDefault();
        oneShotHighlight.current = false;
        setHighlightMode((enabled) => !enabled);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const viewerHighlights = useMemo<ViewerHighlight[]>(() => highlights.filter((item) => item.selector.kind === "pdf").map((item) => {
    const selector = item.selector as PdfSelector;
    return {
      id: item.id,
      dbId: item.id,
      type: "text",
      content: { text: item.quotedText },
      position: {
        boundingRect: toScaled(selector.boundingRect, selector.pageNumber),
        rects: selector.rects.map((rect) => toScaled(rect, selector.pageNumber)),
      },
    };
  }), [highlights]);

  useEffect(() => {
    registerScroll((item) => {
      const mapped = viewerHighlights.find((highlight) => highlight.dbId === item.id);
      if (mapped) highlighterUtils.current?.scrollToHighlight(mapped);
    });
  }, [registerScroll, viewerHighlights]);

  useEffect(() => {
    if (!activeId) return;
    const selected = viewerHighlights.find((item) => item.dbId === activeId);
    if (selected) highlighterUtils.current?.scrollToHighlight(selected);
  }, [activeId, viewerHighlights]);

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
      <div className="reader-tools pdf-tools">
        <span>Faithful PDF</span>
        <div><button className={highlightMode ? "highlight-mode-control active" : "highlight-mode-control"} aria-pressed={highlightMode} title="Toggle highlight mode (H)" onClick={() => { oneShotHighlight.current = false; setHighlightMode((enabled) => !enabled); }}>⌁ Highlight</button><button onClick={() => setScale(.9)}>−</button><button onClick={() => setScale("page-width")}>Fit</button><button onClick={() => setScale(1.35)}>+</button></div>
      </div>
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
                  if (page > 1) window.setTimeout(() => utils.getViewer()?.scrollPageIntoView({ pageNumber: page }), 350);
                }}
                selectionTip={highlightMode ? <SelectionAction onCreate={onCreate} savingLock={savingSelection} onComplete={finishAutoHighlight} /> : null}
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
