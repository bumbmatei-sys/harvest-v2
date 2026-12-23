import { describe, expect, it } from "vitest";
import { pastedLink } from "../../src/lib/link-paste";

describe("a pasted address", () => {
  it("gets https:// and a name and icon from its own host", () => {
    expect(pastedLink(" instagram.com/openfields ")).toEqual({ url: "https://instagram.com/openfields", name: "Instagram", icon: "globe" });
    expect(pastedLink("https://www.youtube.com/watch?v=abc")).toMatchObject({ name: "YouTube", icon: "video" });
    expect(pastedLink("m.youtube.com/x")).toMatchObject({ name: "YouTube" });
    expect(pastedLink("example.org/give.pdf")).toMatchObject({ name: "PDF", icon: "book" });
    expect(pastedLink("www.example.org")).toEqual({ url: "https://www.example.org/", name: "example.org", icon: "globe" });
  });
  it("is refused when it is not a web address, and never becomes another scheme", () => {
    for (const bad of ["", "hello", "two words.com", "javascript:alert(1)", "mailto:a@b.co", "http://example.org", "https://user:pw@example.org"]) expect(pastedLink(bad).url, bad).toBeNull();
    expect(pastedLink("notinstagram.com.evil.org").name).toBe("notinstagram.com.evil.org");
  });
});
