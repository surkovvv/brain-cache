import path from "node:path";
import { config } from "@/lib/config";

export const supportedCardImageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"] as const;

function hasBytes(data: Uint8Array, offset: number, bytes: number[]) {
  return bytes.every((byte, index) => data[offset + index] === byte);
}

function hasAscii(data: Uint8Array, offset: number, value: string) {
  return [...value].every((character, index) => data[offset + index] === character.charCodeAt(0));
}

export function detectedImageType(data: Uint8Array) {
  if (hasBytes(data, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (hasBytes(data, 0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (hasAscii(data, 0, "GIF87a") || hasAscii(data, 0, "GIF89a")) return "image/gif";
  if (hasAscii(data, 0, "RIFF") && hasAscii(data, 8, "WEBP")) return "image/webp";
  if (hasAscii(data, 4, "ftyp") && (hasAscii(data, 8, "avif") || hasAscii(data, 8, "avis"))) return "image/avif";
  return null;
}

export function safeImageFilename(value: string) {
  const basename = path.basename(value || "image").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (basename || "image").slice(0, 255);
}

export async function readCardImage(file: File) {
  if (file.size <= 0) throw new Error("Image is empty.");
  if (file.size > config.maxCardImageBytes) throw new Error(`Image exceeds the ${Math.round(config.maxCardImageBytes / 1024 / 1024)} MiB limit.`);
  const data = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectedImageType(data);
  if (!mimeType || !supportedCardImageTypes.includes(mimeType as typeof supportedCardImageTypes[number])) {
    throw new Error("Use a PNG, JPEG, WebP, GIF, or AVIF image.");
  }
  return { data, mimeType, filename: safeImageFilename(file.name) };
}
