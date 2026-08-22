"use client";

import Link from "next/link";
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import type { ConceptRecord, HighlightRecord } from "@/lib/types";

function HighlightEditor({ highlight, onChange, onDelete }: {
  highlight: HighlightRecord;
  onChange: (highlight: HighlightRecord) => void;
  onDelete: (id: string) => void;
}) {
  const [draft, setDraft] = useState(highlight);
  const [conceptInput, setConceptInput] = useState("");
  const [suggestions, setSuggestions] = useState<ConceptRecord[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const baseline = useRef(JSON.stringify({ thesis: highlight.thesis, thought: highlight.thought, application: highlight.application, concepts: highlight.concepts.map((item) => item.name) }));

  useEffect(() => {
    setDraft(highlight);
    baseline.current = JSON.stringify({ thesis: highlight.thesis, thought: highlight.thought, application: highlight.application, concepts: highlight.concepts.map((item) => item.name) });
    setSaveState("saved");
  }, [highlight.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const payload = { thesis: draft.thesis, thought: draft.thought, application: draft.application, concepts: draft.concepts.map((item) => item.name) };
    const serialized = JSON.stringify(payload);
    if (serialized === baseline.current) return;
    setSaveState("saving");
    const timer = window.setTimeout(async () => {
      const response = await fetch(`/api/highlights/${draft.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      if (response.ok) {
        const saved = await response.json();
        baseline.current = JSON.stringify({ thesis: saved.thesis, thought: saved.thought, application: saved.application, concepts: saved.concepts.map((item: ConceptRecord) => item.name) });
        setDraft(saved); onChange(saved); setSaveState("saved");
      } else setSaveState("error");
    }, 650);
    return () => window.clearTimeout(timer);
  }, [draft, onChange]);

  useEffect(() => {
    if (!conceptInput.trim()) { setSuggestions([]); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => fetch(`/api/concepts?q=${encodeURIComponent(conceptInput)}`, { signal: controller.signal }).then((response) => response.json()).then(setSuggestions).catch(() => undefined), 180);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [conceptInput]);

  function addConcept(name: string) {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean || draft.concepts.some((item) => item.name.toLocaleLowerCase() === clean.toLocaleLowerCase())) { setConceptInput(""); return; }
    setDraft((current) => ({ ...current, concepts: [...current.concepts, { id: `new-${clean}`, name: clean, createdAt: "" }] }));
    setConceptInput(""); setSuggestions([]);
  }

  function onConceptKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addConcept(conceptInput); }
  }

  async function remove() {
    if (!window.confirm("Delete this highlight and its note?")) return;
    const response = await fetch(`/api/highlights/${highlight.id}`, { method: "DELETE" });
    if (response.ok) onDelete(highlight.id);
  }

  return (
    <div className="highlight-editor">
      <div className="editor-heading"><span>NOTE</span><small className={`save-${saveState}`}>{saveState === "saving" ? "Saving…" : saveState === "error" ? "Save failed" : "Saved"}</small></div>
      <blockquote>{highlight.quotedText}</blockquote>
      <label>Thesis<textarea rows={3} placeholder="What is the author claiming?" value={draft.thesis} onChange={(event) => setDraft({ ...draft, thesis: event.target.value })} /></label>
      <label>My thought<textarea rows={4} placeholder="What do you make of it?" value={draft.thought} onChange={(event) => setDraft({ ...draft, thought: event.target.value })} /></label>
      <label>Application<textarea rows={3} placeholder="Where could this be useful?" value={draft.application} onChange={(event) => setDraft({ ...draft, application: event.target.value })} /></label>
      <label>Concepts</label>
      <div className="concept-input-wrap">
        <div className="concept-chips">
          {draft.concepts.map((concept) => <span key={concept.id}>{concept.id.startsWith("new-") ? concept.name : <Link href={`/concepts/${concept.id}`}>{concept.name}</Link>}<button aria-label={`Remove ${concept.name}`} onClick={() => setDraft((current) => ({ ...current, concepts: current.concepts.filter((item) => item.name !== concept.name) }))}>×</button></span>)}
        </div>
        <input placeholder="Add a concept…" value={conceptInput} onChange={(event) => setConceptInput(event.target.value)} onKeyDown={onConceptKeyDown} onBlur={() => { if (!suggestions.length) addConcept(conceptInput); }} />
        {suggestions.length > 0 && <div className="concept-suggestions">{suggestions.map((suggestion) => <button key={suggestion.id} onMouseDown={(event) => event.preventDefault()} onClick={() => addConcept(suggestion.name)}>{suggestion.name}</button>)}<button onMouseDown={(event) => event.preventDefault()} onClick={() => addConcept(conceptInput)}>Create “{conceptInput}”</button></div>}
      </div>
      <button className="delete-note" onClick={remove}>Delete highlight</button>
    </div>
  );
}

export function HighlightsPanel({ highlights, activeId, onActivate, onChange, onDelete, onClose }: {
  highlights: HighlightRecord[];
  activeId: string | null;
  onActivate: (highlight: HighlightRecord) => void;
  onChange: (highlight: HighlightRecord) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const active = highlights.find((highlight) => highlight.id === activeId);
  return (
    <aside className="notes-panel">
      <div className="notes-panel-header">
        <p className="panel-label">HIGHLIGHTS</p>
        <div className="notes-panel-heading-actions">
          <span>{highlights.length}</span>
          <button className="panel-toggle" type="button" aria-label="Hide highlights" title="Hide highlights" onClick={onClose}>→</button>
        </div>
      </div>
      {active ? <HighlightEditor key={active.id} highlight={active} onChange={onChange} onDelete={onDelete} /> : highlights.length ? (
        <div className="highlight-list">{highlights.map((highlight, index) => <button key={highlight.id} onClick={() => onActivate(highlight)}><span>{String(index + 1).padStart(2, "0")}</span><q>{highlight.quotedText}</q>{highlight.concepts.length > 0 && <small>{highlight.concepts.map((item) => item.name).join(" · ")}</small>}</button>)}</div>
      ) : (
        <div className="panel-empty notes-empty"><div>✦</div><p>Select a passage, then press <strong>Highlight</strong> or <strong>H</strong>.</p></div>
      )}
      {active && <button className="back-to-highlights" onClick={() => onActivate(active)}>Located in text ↑</button>}
    </aside>
  );
}
