"use client";

import { MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import type { CardRecord, DocumentRecord, HighlightRecord, HighlightSelector, HtmlSelector } from "@/lib/types";

function textOffset(block: HTMLElement, node: Node, offset: number) {
  const range = document.createRange();
  range.selectNodeContents(block);
  try { range.setEnd(node, offset); } catch { return 0; }
  return range.toString().length;
}

function pointAtOffset(block: HTMLElement, offset: number) {
  const walker = document.createTreeWalker(block, 4);
  let consumed = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (consumed + node.length >= offset) return { node, offset: Math.max(0, offset - consumed) };
    consumed += node.length;
  }
  return { node: block, offset: block.childNodes.length };
}

function rangeForSelector(root: HTMLElement, selector: HtmlSelector) {
  const startBlock = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(selector.startBlockId)}"]`);
  const endBlock = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(selector.endBlockId)}"]`);
  if (!startBlock || !endBlock) return null;
  const start = pointAtOffset(startBlock, selector.startOffset);
  const end = pointAtOffset(endBlock, selector.endOffset);
  const range = document.createRange();
  try { range.setStart(start.node, start.offset); range.setEnd(end.node, end.offset); return range; } catch { return null; }
}

function clearFallbackMarks(root: HTMLElement) {
  for (const mark of [...root.querySelectorAll<HTMLElement>("mark[data-margin-highlight]")]) {
    const parent = mark.parentNode;
    mark.replaceWith(...mark.childNodes);
    parent?.normalize();
  }
}

function wrapBlockSegment(block: HTMLElement, startOffset: number, endOffset: number, highlightId: string, active: boolean) {
  if (endOffset <= startOffset) return;
  const walker = document.createTreeWalker(block, 4);
  const segments: Array<{ node: Text; start: number; end: number }> = [];
  let consumed = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const nodeStart = consumed;
    const nodeEnd = consumed + node.length;
    const start = Math.max(startOffset, nodeStart) - nodeStart;
    const end = Math.min(endOffset, nodeEnd) - nodeStart;
    if (start < end) segments.push({ node, start, end });
    consumed = nodeEnd;
  }
  for (const segment of segments.reverse()) {
    const range = document.createRange();
    range.setStart(segment.node, segment.start);
    range.setEnd(segment.node, segment.end);
    const mark = document.createElement("mark");
    mark.dataset.marginHighlight = highlightId;
    mark.className = active ? "margin-highlight active" : "margin-highlight";
    range.surroundContents(mark);
  }
}

function applyFallbackHighlight(root: HTMLElement, selector: HtmlSelector, highlightId: string, active: boolean) {
  const blocks = [...root.querySelectorAll<HTMLElement>("[data-block-id]")];
  const startIndex = blocks.findIndex((block) => block.dataset.blockId === selector.startBlockId);
  const endIndex = blocks.findIndex((block) => block.dataset.blockId === selector.endBlockId);
  if (startIndex < 0 || endIndex < startIndex) return;
  for (let index = startIndex; index <= endIndex; index += 1) {
    const block = blocks[index];
    const start = index === startIndex ? selector.startOffset : 0;
    const end = index === endIndex ? selector.endOffset : (block.textContent?.length || 0);
    wrapBlockSegment(block, start, end, highlightId, active);
  }
}

export function HtmlReader({ document: source, highlights, activeId, onActivate, onCreate, onCreateCard, locatedCard }: {
  document: DocumentRecord;
  highlights: HighlightRecord[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onCreate: (text: string, selector: HighlightSelector) => Promise<HighlightRecord>;
  onCreateCard: (text: string, selector: HighlightSelector) => void;
  locatedCard: CardRecord | null;
}) {
  const [html, setHtml] = useState("");
  const [fontSize, setFontSize] = useState(19);
  const [hasSelection, setHasSelection] = useState(false);
  const [saving, setSaving] = useState(false);
  const articleRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const progressTimer = useRef<number | null>(null);
  const savingSelection = useRef(false);
  const pendingSelection = useRef<{ text: string; selector: HtmlSelector } | null>(null);

  useEffect(() => { fetch(`/api/documents/${source.id}/content`).then((response) => response.text()).then(setHtml); }, [source.id]);

  useEffect(() => {
    const style = document.createElement("style");
    style.dataset.marginHighlightStyles = "true";
    style.textContent = "::highlight(saved-highlight){background:#f3d887;color:inherit}::highlight(active-highlight){background:#efaa78;color:inherit}::highlight(located-card){background:#c8ddd4;color:inherit;text-decoration:underline;text-decoration-color:#496c5a}";
    document.head.append(style);
    return () => style.remove();
  }, []);

  useEffect(() => {
    if (!html || !articleRef.current) return;
    const article = articleRef.current;
    const registry = (CSS as unknown as { highlights?: Map<string, Highlight> }).highlights;
    if (registry && typeof Highlight !== "undefined") {
      const saved = new Highlight();
      const active = new Highlight();
      const card = new Highlight();
      for (const item of highlights) {
        if (item.selector.kind !== "html") continue;
        const range = rangeForSelector(article, item.selector);
        if (range) (item.id === activeId ? active : saved).add(range);
      }
      registry.set("saved-highlight", saved);
      registry.set("active-highlight", active);
      if (locatedCard?.selector.kind === "html") {
        const range = rangeForSelector(article, locatedCard.selector);
        if (range) card.add(range);
      }
      registry.set("located-card", card);
      article.dataset.highlightMode = "css";
      return () => { registry.delete("saved-highlight"); registry.delete("active-highlight"); registry.delete("located-card"); };
    }
    try {
      clearFallbackMarks(article);
      for (const item of highlights) {
        if (item.selector.kind === "html") applyFallbackHighlight(article, item.selector, item.id, item.id === activeId);
      }
      article.dataset.highlightMode = "dom";
    } catch (error) {
      console.error("Could not render saved HTML highlights", error);
    }
    return () => clearFallbackMarks(article);
  }, [html, highlights, activeId, locatedCard]);

  useEffect(() => {
    if (!html || !source.progress?.locator.blockId) return;
    window.setTimeout(() => articleRef.current?.querySelector(`[data-block-id="${CSS.escape(String(source.progress?.locator.blockId))}"]`)?.scrollIntoView({ block: "start" }), 60);
  }, [html, source.progress]);

  useEffect(() => {
    if (!activeId || !articleRef.current) return;
    const item = highlights.find((highlight) => highlight.id === activeId);
    if (item?.selector.kind === "html") articleRef.current.querySelector(`[data-block-id="${CSS.escape(item.selector.startBlockId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeId, highlights]);

  useEffect(() => {
    if (!locatedCard || locatedCard.selector.kind !== "html" || !articleRef.current) return;
    articleRef.current.querySelector(`[data-block-id="${CSS.escape(locatedCard.selector.startBlockId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [html, locatedCard]);

  const saveProgress = useCallback(() => {
    const container = scrollRef.current;
    const article = articleRef.current;
    if (!container || !article) return;
    const blocks = [...article.querySelectorAll<HTMLElement>("[data-block-id]")];
    const visible = blocks.find((block) => block.getBoundingClientRect().bottom > container.getBoundingClientRect().top + 20) || blocks.at(-1);
    const max = Math.max(1, container.scrollHeight - container.clientHeight);
    void fetch(`/api/documents/${source.id}/progress`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locator: { kind: "html", blockId: visible?.dataset.blockId || "block-1", scrollTop: container.scrollTop }, percentage: Math.min(1, container.scrollTop / max) }),
    });
  }, [source.id]);

  function onScroll() {
    if (progressTimer.current) window.clearTimeout(progressTimer.current);
    progressTimer.current = window.setTimeout(saveProgress, 500);
  }

  function readSelection() {
    const selection = window.getSelection();
    const article = articleRef.current;
    if (!selection || selection.isCollapsed || !article || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!article.contains(range.commonAncestorContainer)) return null;
    const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer as Element : range.startContainer.parentElement;
    const endElement = range.endContainer.nodeType === Node.ELEMENT_NODE ? range.endContainer as Element : range.endContainer.parentElement;
    const startBlock = startElement?.closest<HTMLElement>("[data-block-id]");
    const endBlock = endElement?.closest<HTMLElement>("[data-block-id]");
    const exact = range.toString();
    if (!startBlock?.dataset.blockId || !endBlock?.dataset.blockId || !exact.trim()) return null;
    const startOffset = textOffset(startBlock, range.startContainer, range.startOffset);
    const endOffset = textOffset(endBlock, range.endContainer, range.endOffset);
    const selector: HtmlSelector = {
      kind: "html", startBlockId: startBlock.dataset.blockId, startOffset,
      endBlockId: endBlock.dataset.blockId, endOffset, exact,
      prefix: startBlock.textContent?.slice(Math.max(0, startOffset - 32), startOffset) || "",
      suffix: endBlock.textContent?.slice(endOffset, endOffset + 32) || "",
    };
    return { text: selector.exact, selector };
  }

  function rememberSelection() {
    const selected = readSelection();
    if (!selected) return;
    pendingSelection.current = selected;
    setHasSelection(true);
  }

  function clearSelection() {
    pendingSelection.current = null;
    setHasSelection(false);
    window.getSelection()?.removeAllRanges();
  }

  async function createHighlightFromSelection() {
    const selected = pendingSelection.current || readSelection();
    if (!selected || savingSelection.current) return;
    savingSelection.current = true;
    setSaving(true);
    try { await onCreate(selected.text, selected.selector); clearSelection(); }
    catch (error) { console.error("Could not save highlight", error); }
    finally { savingSelection.current = false; setSaving(false); }
  }

  function createCardFromSelection() {
    const selected = pendingSelection.current || readSelection();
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
  });

  function activateFromPoint(event: MouseEvent<HTMLElement>) {
    if (window.getSelection()?.toString()) return;
    const marked = (event.target as Element).closest<HTMLElement>("mark[data-margin-highlight]");
    if (marked?.dataset.marginHighlight) { onActivate(marked.dataset.marginHighlight); return; }
    const native = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
    const caret = native.caretRangeFromPoint?.(event.clientX, event.clientY);
    if (!caret) return;
    const element = caret.startContainer.nodeType === Node.ELEMENT_NODE ? caret.startContainer as Element : caret.startContainer.parentElement;
    const block = element?.closest<HTMLElement>("[data-block-id]");
    if (!block?.dataset.blockId) return;
    const offset = textOffset(block, caret.startContainer, caret.startOffset);
    const blockOrder = [...articleRef.current!.querySelectorAll<HTMLElement>("[data-block-id]")].map((item) => item.dataset.blockId);
    const pointIndex = blockOrder.indexOf(block.dataset.blockId);
    const match = highlights.find((item) => {
      if (item.selector.kind !== "html") return false;
      const start = blockOrder.indexOf(item.selector.startBlockId);
      const end = blockOrder.indexOf(item.selector.endBlockId);
      if (pointIndex < start || pointIndex > end) return false;
      if (pointIndex === start && offset < item.selector.startOffset) return false;
      if (pointIndex === end && offset > item.selector.endOffset) return false;
      return true;
    });
    if (match) onActivate(match.id);
  }

  return (
    <div className="html-reader" ref={scrollRef} onScroll={onScroll}>
      <div className="reader-tools">
        <span>Reader mode</span>
        <div>{saving && <span className="auto-highlight-status">Highlighting…</span>}<button className="highlight-mode-control" disabled={!hasSelection || saving} title="Highlight selection (H)" onMouseDown={(event) => event.preventDefault()} onClick={() => void createHighlightFromSelection()}>⌁ Highlight</button><button className="card-selection-control" disabled={!hasSelection} title="Create card from selection (Shift+C)" onMouseDown={(event) => event.preventDefault()} onClick={createCardFromSelection}>＋ Card <kbd>⇧C</kbd></button><button aria-label="Decrease text size" onClick={() => setFontSize((size) => Math.max(15, size - 1))}>A−</button><button aria-label="Increase text size" onClick={() => setFontSize((size) => Math.min(26, size + 1))}>A+</button></div>
      </div>
      {!html ? <div className="reader-loading"><span className="spinner" /> Loading snapshot…</div> : (
        <article
          ref={articleRef}
          className="article-content"
          style={{ fontSize }}
          onMouseUp={rememberSelection}
          onClick={activateFromPoint}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </div>
  );
}
