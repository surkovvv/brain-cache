import dns from "node:dns/promises";
import net from "node:net";
import { config } from "@/lib/config";

const dnsCache = new Map<string, { expires: number; addresses: string[] }>();

export function normalizeUrl(input: string) {
  const url = new URL(input.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only public HTTP and HTTPS URLs are supported.");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are not supported.");
  url.hash = "";
  return url.toString();
}

function isBlockedIpv4(address: string) {
  const [a, b] = address.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export function isPrivateOrReservedIp(address: string) {
  if (net.isIPv4(address)) return isBlockedIpv4(address);
  if (!net.isIPv6(address)) return true;
  const normalized = address.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) return true;
  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  return mapped ? isBlockedIpv4(mapped) : false;
}

async function resolveHost(hostname: string) {
  if (net.isIP(hostname)) return [hostname];
  const cached = dnsCache.get(hostname);
  if (cached && cached.expires > Date.now()) return cached.addresses;
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  const addresses = records.map((record) => record.address);
  dnsCache.set(hostname, { addresses, expires: Date.now() + 60_000 });
  return addresses;
}

export async function validatePublicHttpUrl(input: string) {
  const normalized = normalizeUrl(input);
  const url = new URL(normalized);
  const addresses = await resolveHost(url.hostname);
  if (!addresses.length || addresses.some(isPrivateOrReservedIp)) throw new Error("Private or reserved network addresses are not allowed.");
  return normalized;
}

export interface LimitedResponse {
  url: string;
  status: number;
  headers: Headers;
  data: Uint8Array;
}

export async function fetchWithLimits(input: string, maxBytes: number, redirects = 5): Promise<LimitedResponse> {
  let current = await validatePublicHttpUrl(input);
  for (let redirect = 0; redirect <= redirects; redirect += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.fetchTimeoutMs);
    try {
      const response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Margin Reader/0.1 (+local personal reader)",
          Accept: "text/html,application/pdf,image/*;q=0.8,*/*;q=0.5",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new Error(`Redirect ${response.status} did not include a Location header.`);
        current = await validatePublicHttpUrl(new URL(location, current).toString());
        continue;
      }
      if (!response.ok) throw new Error(`Source returned HTTP ${response.status}.`);
      const announced = Number(response.headers.get("content-length"));
      if (Number.isFinite(announced) && announced > maxBytes) throw new Error(`Source exceeds the ${Math.round(maxBytes / 1024 / 1024)} MiB limit.`);
      if (!response.body) throw new Error("Source returned an empty response.");
      const chunks: Uint8Array[] = [];
      let total = 0;
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(`Source exceeds the ${Math.round(maxBytes / 1024 / 1024)} MiB limit.`);
        }
        chunks.push(value);
      }
      const data = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { url: response.url || current, status: response.status, headers: response.headers, data };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Too many redirects.");
}
