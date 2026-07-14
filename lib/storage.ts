import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";

const blobDir = path.join(config.dataDir, "blobs");

export function blobPath(hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid blob hash");
  return path.join(blobDir, hash.slice(0, 2), hash.slice(2));
}

export function putBlob(data: Uint8Array, mimeType: string) {
  const hash = crypto.createHash("sha256").update(data).digest("hex");
  const destination = blobPath(hash);
  if (!fs.existsSync(destination)) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temporary, data, { flag: "wx" });
    fs.renameSync(temporary, destination);
  }
  getDb().prepare(`
    INSERT INTO blobs(hash, mime_type, size, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(hash) DO NOTHING
  `).run(hash, mimeType || "application/octet-stream", data.byteLength, new Date().toISOString());
  return { hash, size: data.byteLength, mimeType: mimeType || "application/octet-stream" };
}

export function getBlob(hash: string) {
  const row = getDb().prepare("SELECT mime_type, size FROM blobs WHERE hash = ?").get(hash) as
    | { mime_type: string; size: number }
    | undefined;
  if (!row) return null;
  const file = blobPath(hash);
  if (!fs.existsSync(file)) return null;
  return { path: file, mimeType: row.mime_type, size: Number(row.size) };
}
