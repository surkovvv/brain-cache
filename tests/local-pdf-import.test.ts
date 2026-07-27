import { describe, expect, it } from "vitest";
import { getDocument } from "@/lib/db";
import { createLocalPdfImport, validateLocalPdf } from "@/lib/import/service";

function createMinimalPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <<>> /Contents 4 0 R >>",
    "<< /Length 0 >>\nstream\n\nendstream",
    "<< /Title (Local Paper) /Author (Ada Lovelace) >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(new TextEncoder().encode(pdf).byteLength);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(pdf).byteLength;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

describe("local PDF import", () => {
  it("validates PDF bytes instead of trusting the filename", () => {
    expect(() => validateLocalPdf("notes.pdf", new TextEncoder().encode("not a pdf")))
      .toThrow("Choose a valid PDF file.");
    expect(() => validateLocalPdf("empty.pdf", new Uint8Array()))
      .toThrow("PDF is empty.");
  });

  it("stores a local PDF and reuses the same content snapshot", async () => {
    const data = createMinimalPdf();
    const first = await createLocalPdfImport("../local-paper.pdf", data);
    const document = getDocument(first.documentId);

    expect(first.existing).toBe(false);
    expect(document).toMatchObject({
      type: "pdf",
      status: "ready",
      title: "Local Paper",
      author: "Ada Lovelace",
      siteName: "Local PDF",
    });
    expect(document?.sourceUrl).toMatch(/^local-pdf:\/\/sha256\/[a-f0-9]{64}\/local-paper\.pdf$/);
    expect(document?.metadata).toMatchObject({ fileName: "local-paper.pdf", source: "local", pageCount: 1 });

    const second = await createLocalPdfImport("renamed.pdf", data);
    expect(second).toMatchObject({ documentId: first.documentId, existing: true });
  });
});
