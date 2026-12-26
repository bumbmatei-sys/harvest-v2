import { describe, expect, it } from "vitest";
import { qrDestination } from "../../src/lib/quick-qr";

describe("qrDestination", () => {
  it("accepts a public https link and cleans it", () => {
    expect(qrDestination("https://theharvestos.com")).toBe("https://theharvestos.com/");
    expect(qrDestination("  https://example.org/give?fund=building  ")).toBe("https://example.org/give?fund=building");
  });
  it("refuses everything else", () => {
    for (const bad of ["", "   ", "http://example.org", "javascript:alert(1)", "ftp://example.org", "https://localhost", "https://user:pw@example.org", "not a link", `https://example.org/${"a".repeat(200)}`]) expect(qrDestination(bad), bad).toBeNull();
  });
});
