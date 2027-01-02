import { describe, expect, it } from "vitest";
import { httpsAddressOf } from "../../src/components/link-in-bio/https-input";
import { safeHttpsUrl } from "../../src/lib/link-in-bio";

describe("the link field with its fixed https://", () => {
  it("keeps one scheme however the address arrives", () => {
    expect(httpsAddressOf("example.org/a")).toBe("https://example.org/a");
    expect(httpsAddressOf(" https://example.org")).toBe("https://example.org");
    expect(httpsAddressOf("HTTPS://https://example.org")).toBe("https://example.org");
    expect(httpsAddressOf("")).toBe("");
    expect(httpsAddressOf("https://")).toBe("");
  });
  it("trims before it looks, takes http:// for https:// only where told, and cuts nothing off", () => {
    expect(httpsAddressOf(" example.org/b ")).toBe("https://example.org/b");
    expect(httpsAddressOf("http://youtube.com/watch?v=abc", true)).toBe("https://youtube.com/watch?v=abc");
    expect(httpsAddressOf("http://example.org")).toBe("https://http://example.org");
    const long = `https://example.org/${"a".repeat(500 - "https://example.org/".length)}`;
    expect(httpsAddressOf(long)).toBe(long);
  });
  it("keeps an address over the limit whole, and the check refuses it", () => {
    const over = `https://example.org/${"a".repeat(2100)}`;
    expect(httpsAddressOf(over)).toBe(over);
    expect(safeHttpsUrl(over)).toBeNull();
  });
  it("never turns another scheme into a web address that passes", () => {
    for (const typed of ["http://example.org", "javascript:alert(1)", "mailto:a@example.org"]) expect(safeHttpsUrl(httpsAddressOf(typed))).toBeNull();
  });
});
