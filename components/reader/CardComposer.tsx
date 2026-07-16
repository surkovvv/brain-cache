"use client";

import { FormEvent, useEffect, useState } from "react";
import type { CardRecord, HighlightSelector } from "@/lib/types";
import { CardImagePicker, imageFromClipboard } from "@/components/CardImagePicker";

export interface CardAnchor {
  quotedText: string;
  selector: HighlightSelector;
}

export function CardComposer({ documentId, anchor, onClose, onCreated }: {
  documentId: string;
  anchor: CardAnchor;
  onClose: () => void;
  onCreated: (card: CardRecord) => void;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(anchor.quotedText);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [image, setImage] = useState<File | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    function onPaste(event: ClipboardEvent) {
      if (event.defaultPrevented) return;
      const pasted = imageFromClipboard(event);
      if (pasted) { event.preventDefault(); setImage(pasted); setError(""); }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);
    return () => { window.removeEventListener("keydown", onKeyDown); window.removeEventListener("paste", onPaste); };
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = { documentId, quotedText: anchor.quotedText, selector: anchor.selector, question, answer };
      const form = image ? new FormData() : null;
      if (form && image) { form.set("payload", JSON.stringify(payload)); form.set("image", image); }
      const response = await fetch("/api/cards", form ? { method: "POST", body: form } : {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({ error: `Card could not be saved (HTTP ${response.status}).` }));
      if (!response.ok) throw new Error(result.error || "Card could not be saved.");
      onCreated(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Card could not be saved.");
      setSaving(false);
    }
  }

  return (
    <div className="card-composer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="card-composer" role="dialog" aria-modal="true" aria-labelledby="card-composer-title">
        <div className="card-composer-heading">
          <div><p className="eyebrow">NEW CARD</p><h2 id="card-composer-title">Make it recallable</h2></div>
          <button className="icon-button" aria-label="Close card editor" onClick={onClose}>×</button>
        </div>
        <blockquote>{anchor.quotedText}</blockquote>
        <form onSubmit={submit}>
          <label>Question<textarea autoFocus required rows={3} placeholder="What do you want to be able to recall?" value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
          <label>Answer<textarea required rows={5} value={answer} onChange={(event) => setAnswer(event.target.value)} /></label>
          <CardImagePicker file={image} image={null} disabled={saving} onFile={(file) => { setImage(file); setError(""); }} onRemove={() => setImage(null)} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="card-composer-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
            <button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Create card"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
