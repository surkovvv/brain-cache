import { describe, expect, it } from "vitest";
import { extractHtmlDocument } from "@/lib/import/html";
import { getDb } from "@/lib/db";

const paragraph = "A stable annotation needs a precise source location, enough surrounding context, and an immutable document snapshot. ".repeat(4);

describe("HTML import", () => {
  it("extracts reader content, assigns stable blocks, and removes active content", async () => {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    getDb().prepare(`INSERT INTO documents(id, source_url, normalized_url, status, title, created_at, updated_at) VALUES (?, ?, ?, 'importing', 'Test', ?, ?)`)
      .run(id, "https://example.com/post", `https://example.com/post?id=${id}`, now, now);
    const result = await extractHtmlDocument(id, `
      <!doctype html><html><head><title>Reader test</title><link rel="canonical" href="https://example.com/canonical"></head>
      <body><nav>Navigation</nav><article><h1>A useful article</h1><p>${paragraph}</p>
      <img alt="diagram" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">
      <script>alert('xss')</script><form><input name="secret"></form></article></body></html>
    `, "https://example.com/post");

    expect(result).not.toBeNull();
    const content = new TextDecoder().decode(result!.content);
    expect(result!.title).toBe("Reader test");
    expect(result!.canonicalUrl).toBe("https://example.com/canonical");
    expect(result!.outline[0]).toMatchObject({ id: "block-1", label: "A useful article" });
    expect(content).toContain('data-block-id="block-1"');
    expect(content).toContain("data:image/gif");
    expect(content).not.toContain("<script");
    expect(content).not.toContain("<form");
  });
});
