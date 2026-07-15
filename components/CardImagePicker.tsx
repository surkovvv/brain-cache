"use client";

import { ClipboardEvent, DragEvent, useEffect, useRef, useState } from "react";
import type { CardImage } from "@/lib/types";

const accept = "image/png,image/jpeg,image/webp,image/gif,image/avif";

export function imageFromClipboard(event: ClipboardEvent | globalThis.ClipboardEvent) {
  const clipboard = event.clipboardData;
  if (!clipboard) return null;
  for (const item of [...clipboard.items]) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  }
  return null;
}

export function CardImagePicker({ file, image, disabled = false, onFile, onRemove }: {
  file: File | null;
  image: CardImage | null;
  disabled?: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const source = preview || (image ? `/api/assets/${image.hash}` : null);

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (disabled) return;
    const dropped = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"));
    if (dropped) onFile(dropped);
  }

  function paste(event: ClipboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const pasted = imageFromClipboard(event);
    if (pasted) { event.preventDefault(); onFile(pasted); }
  }

  return (
    <div className={`card-image-picker${source ? " has-image" : ""}`} tabIndex={0} onPaste={paste} onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      {source ? <img src={source} alt="Card attachment preview" /> : <div><b>Image</b><span>Paste, drop, or choose a screenshot</span></div>}
      <div className="card-image-actions">
        <button type="button" className="text-button" disabled={disabled} onClick={() => inputRef.current?.click()}>{source ? "Replace" : "Choose image"}</button>
        {source && <button type="button" className="text-button remove-image" disabled={disabled} onClick={onRemove}>Remove</button>}
      </div>
      <input
        ref={inputRef}
        hidden
        type="file"
        accept={accept}
        onChange={(event) => { const selected = event.target.files?.[0]; if (selected) onFile(selected); event.target.value = ""; }}
      />
    </div>
  );
}
