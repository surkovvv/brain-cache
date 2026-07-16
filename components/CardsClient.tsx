"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { CardListItem } from "@/lib/types";
import { CardImagePicker } from "@/components/CardImagePicker";

function CardItem({ card, onDelete, onChange }: { card: CardListItem; onDelete: (id: string) => void; onChange: (card: CardListItem) => void }) {
  const [question, setQuestion] = useState(card.question);
  const [answer, setAnswer] = useState(card.answer);
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageSaving, setImageSaving] = useState(false);
  const [imageError, setImageError] = useState("");
  const dirty = question.trim() !== card.question || answer.trim() !== card.answer;

  async function save() {
    if (!dirty || !question.trim() || !answer.trim()) return;
    setSaving(true);
    const response = await fetch(`/api/cards/${card.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, answer }),
    });
    if (response.ok) onChange({ ...card, ...await response.json() });
    setSaving(false);
  }

  async function remove() {
    if (!window.confirm("Delete this card?")) return;
    const response = await fetch(`/api/cards/${card.id}`, { method: "DELETE" });
    if (response.ok) onDelete(card.id);
  }

  async function uploadImage(file: File) {
    setImageFile(file);
    setImageSaving(true);
    setImageError("");
    const form = new FormData();
    form.set("image", file);
    try {
      const response = await fetch(`/api/cards/${card.id}/image`, { method: "POST", body: form });
      const result = await response.json().catch(() => ({ error: `Image could not be saved (HTTP ${response.status}).` }));
      if (!response.ok) throw new Error(result.error || "Image could not be saved.");
      onChange({ ...card, ...result });
      setImageFile(null);
    } catch (cause) {
      setImageError(cause instanceof Error ? cause.message : "Image could not be saved.");
      setImageFile(null);
    } finally {
      setImageSaving(false);
    }
  }

  async function removeImage() {
    setImageSaving(true);
    setImageError("");
    const response = await fetch(`/api/cards/${card.id}/image`, { method: "DELETE" });
    if (response.ok) onChange({ ...card, ...await response.json() });
    else setImageError("Image could not be removed.");
    setImageSaving(false);
  }

  return (
    <article className="memory-card">
      <div className="memory-card-source">
        <span>{card.document.type?.toUpperCase()}</span>
        <Link href={`/reader/${card.documentId}?card=${card.id}`}>{card.document.title} →</Link>
      </div>
      <label>Question<textarea rows={3} value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
      <label>Answer<textarea rows={5} value={answer} onChange={(event) => setAnswer(event.target.value)} /></label>
      <CardImagePicker file={imageFile} image={card.image} disabled={imageSaving} onFile={(file) => void uploadImage(file)} onRemove={() => void removeImage()} />
      {imageError && <p className="form-error" role="alert">{imageError}</p>}
      <details><summary>Source context</summary><blockquote>{card.quotedText}</blockquote></details>
      <div className="memory-card-actions">
        <button className="delete-note" onClick={remove}>Delete</button>
        <button className="button button-primary" disabled={!dirty || saving || !question.trim() || !answer.trim()} onClick={save}>{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
      </div>
    </article>
  );
}

export function CardsClient() {
  const [cards, setCards] = useState<CardListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/cards", { cache: "no-store" });
    if (response.ok) setCards(await response.json());
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <main className="cards-page">
      <p className="eyebrow">ACTIVE RECALL</p>
      <h1>Cards</h1>
      <p className="page-intro">Questions you made while reading, still connected to their original context.</p>
      {loading ? <div className="empty-state"><span className="spinner" /> Loading cards…</div> : cards.length ? (
        <div className="memory-card-grid">{cards.map((card) => <CardItem
          key={card.id}
          card={card}
          onDelete={(id) => setCards((items) => items.filter((item) => item.id !== id))}
          onChange={(updated) => setCards((items) => items.map((item) => item.id === updated.id ? updated : item))}
        />)}</div>
      ) : <div className="empty-state"><div className="empty-glyph">?</div><h3>No cards yet</h3><p>Select a passage in the reader and press Shift+C.</p></div>}
    </main>
  );
}
