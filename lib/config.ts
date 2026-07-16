import path from "node:path";

const numberFromEnv = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const config = {
  // Runtime-owned content can live outside the source tree; it must not be bundled by Next.js.
  dataDir: path.resolve(/* turbopackIgnore: true */ process.env.KNOWLEDGE_DATA_DIR ?? "./data"),
  maxPdfBytes: numberFromEnv("MAX_PDF_BYTES", 100 * 1024 * 1024),
  maxHtmlBytes: numberFromEnv("MAX_HTML_BYTES", 10 * 1024 * 1024),
  maxAssetBytes: numberFromEnv("MAX_ASSET_BYTES", 25 * 1024 * 1024),
  maxCardImageBytes: numberFromEnv("MAX_CARD_IMAGE_BYTES", 10 * 1024 * 1024),
  maxDocumentAssetsBytes: numberFromEnv("MAX_DOCUMENT_ASSETS_BYTES", 200 * 1024 * 1024),
  fetchTimeoutMs: numberFromEnv("FETCH_TIMEOUT_MS", 30_000),
  browserTimeoutMs: numberFromEnv("BROWSER_TIMEOUT_MS", 60_000),
  ankiConnectKey: process.env.ANKI_CONNECT_KEY?.trim() || null,
};
