import fs from "node:fs";
import { chromium } from "playwright-core";
import { config } from "@/lib/config";
import { validatePublicHttpUrl } from "@/lib/import/security";

const candidates = [
  process.env.CHROME_EXECUTABLE_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter((value): value is string => Boolean(value));

export async function renderPublicPage(url: string) {
  const executablePath = candidates.find((candidate) => fs.existsSync(candidate));
  if (!executablePath) throw new Error("This page needs JavaScript, but no supported Chromium browser was found for the import fallback.");
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    await page.route("**/*", async (route) => {
      const requestUrl = route.request().url();
      if (!requestUrl.startsWith("http://") && !requestUrl.startsWith("https://")) return route.continue();
      try {
        await validatePublicHttpUrl(requestUrl);
        await route.continue();
      } catch {
        await route.abort("blockedbyclient");
      }
    });
    await page.goto(await validatePublicHttpUrl(url), {
      waitUntil: "domcontentloaded",
      timeout: config.browserTimeoutMs,
    });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    const html = await page.content();
    if (Buffer.byteLength(html) > config.maxHtmlBytes) throw new Error("Rendered page exceeds the HTML size limit.");
    return { html, url: page.url() };
  } finally {
    await browser.close();
  }
}
