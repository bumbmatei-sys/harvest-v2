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
  it("never turns another scheme into a web address that passes", () => {
    for (const typed of ["http://example.org", "javascript:alert(1)", "mailto:a@example.org"]) expect(safeHttpsUrl(httpsAddressOf(typed))).toBeNull();
  });
});
