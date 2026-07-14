import { describe, expect, it } from "vitest";
import { isPrivateOrReservedIp, normalizeUrl } from "@/lib/import/security";

describe("URL security", () => {
  it("normalizes public URLs and removes fragments", () => {
    expect(normalizeUrl(" https://Example.com/post?q=1#section ")).toBe("https://example.com/post?q=1");
  });

  it("rejects non-web and credentialed URLs", () => {
    expect(() => normalizeUrl("file:///etc/passwd")).toThrow(/HTTP/);
    expect(() => normalizeUrl("https://user:secret@example.com")).toThrow(/credentials/);
  });

  it.each(["127.0.0.1", "10.0.0.1", "172.20.1.1", "192.168.0.2", "169.254.1.2", "::1", "fd00::1", "fe80::1"])("blocks private address %s", (address) => {
    expect(isPrivateOrReservedIp(address)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])("allows public address %s", (address) => {
    expect(isPrivateOrReservedIp(address)).toBe(false);
  });
});
