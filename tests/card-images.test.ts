import { describe, expect, it } from "vitest";
import { detectedImageType, readCardImage, safeImageFilename } from "@/lib/card-images";

describe("card images", () => {
  it("detects supported image formats from bytes", () => {
    expect(detectedImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectedImageType(new TextEncoder().encode("GIF89a"))).toBe("image/gif");
    expect(detectedImageType(new TextEncoder().encode("not an image"))).toBeNull();
  });

  it("uses detected content type and sanitizes the filename", async () => {
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "screen\u0000shot.png", { type: "application/octet-stream" });
    const image = await readCardImage(png);
    expect(image.mimeType).toBe("image/png");
    expect(image.filename).toBe("screenshot.png");
    expect(safeImageFilename("../capture.png")).toBe("capture.png");
  });

  it("rejects content that is not an image", async () => {
    const text = new File(["hello"], "fake.png", { type: "image/png" });
    await expect(readCardImage(text)).rejects.toThrow("Use a PNG");
  });
});
