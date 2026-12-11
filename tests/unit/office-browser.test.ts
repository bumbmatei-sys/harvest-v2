import { describe, expect, it } from "vitest";
import { addressFieldText, browserAddress, typedScheme, browserFavicon, browserHost, createBookmarkInput, framable } from "../../src/lib/office/browser";
import { can } from "../../src/lib/permissions";
import { roleToken } from "../../src/lib/access-areas";

describe("office browser addresses", () => {
  it("accepts http(s) addresses and adds https:// to a bare domain", () => {
    expect(browserAddress("example.org")).toBe("https://example.org/");
    expect(browserAddress("  example.org/path?q=1#top ")).toBe("https://example.org/path?q=1#top");
    expect(browserAddress("http://example.org")).toBe("http://example.org/");
    expect(browserAddress("HTTPS://Example.org/A")).toBe("https://example.org/A");
    expect(browserAddress("localhost:3000/x")).toBe("https://localhost:3000/x");
    expect(browserAddress("http://127.0.0.1:3100/offline.html")).toBe("http://127.0.0.1:3100/offline.html");
  });
  it("refuses everything else: there is no search engine", () => {
    for (const input of ["", "   ", "hello", "two words", "javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://example.org",
      "mailto:a@example.invalid", "about:blank", "https://user:pw@example.org", "https://", "//example.org", `https://example.org/${"a".repeat(2048)}`]) {
      expect(browserAddress(input), input).toBeNull();
    }
  });
  it("never frames Harvest's own origin (same scheme, host and port), so a page cannot lift the frame's sandbox", () => {
    const app = "https://app.example.org";
    expect(framable("https://app.example.org/workspaces/x", app)).toBe(false);
    expect(framable("https://APP.example.org:443/", app)).toBe(false);
    expect(framable("http://127.0.0.1:3100/offline.html", "http://127.0.0.1:3100")).toBe(false);
    expect(framable("http://localhost:3100/offline.html", "http://127.0.0.1:3100")).toBe(true);
    expect(framable("http://app.example.org/", app)).toBe(true);
    expect(framable("https://app.example.org:8443/", app)).toBe(true);
    expect(framable("https://other.example.org/", app)).toBe(true);
    expect(framable("not an address", app)).toBe(false);
  });
  it("derives the host, the site icon and the field text", () => {
    expect(browserHost("https://example.org:8443/a")).toBe("example.org:8443");
    expect(browserFavicon("https://example.org/a/b")).toBe("https://example.org/favicon.ico");
    expect(addressFieldText("https://example.org/a")).toBe("example.org/a");
    expect(addressFieldText("http://localhost:3221/offline.html")).toBe("http://localhost:3221/offline.html");
    expect(addressFieldText(null)).toBe("");
  });
  it("never shows the scheme twice: the https:// prefix shows only when the field text has no scheme of its own", () => {
    for (const address of ["https://example.org/a", "http://localhost:3221/offline.html", "HTTP://Example.org/"].map((a) => browserAddress(a)!)) {
      const text = addressFieldText(address), prefixShown = !typedScheme(text);
      // What the person sees is the prefix (when shown) followed by the text: exactly one scheme, and it loads the same address.
      const seen = (prefixShown ? "https://" : "") + text;
      expect(seen.match(/https?:\/\//gi), address).toHaveLength(1);
      expect(browserAddress(text)).toBe(address);
    }
    expect(typedScheme("localhost:3221/offline.html")).toBe(false);
    // Typing or pasting a full address still works; a bare domain gets https://.
    expect(browserAddress("http://example.org/x")).toBe("http://example.org/x");
    expect(browserAddress("example.org")).toBe("https://example.org/");
  });
  it("normalizes the bookmark input and rejects unknown keys", () => {
    expect(createBookmarkInput.parse({ url: "example.org" })).toEqual({ url: "https://example.org/" });
    expect(createBookmarkInput.safeParse({ url: "javascript:1" }).success).toBe(false);
    expect(createBookmarkInput.safeParse({ url: "example.org", title: "x".repeat(121) }).success).toBe(false);
    expect(createBookmarkInput.safeParse({ url: "example.org", other: true }).success).toBe(false);
  });
  it("is an Office capability: owners, admins and collaborators with Office access", () => {
    expect(["owner", "admin", "member", "viewer", "guest"].map((role) => can(role, "office:browser"))).toEqual([true, true, false, false, false]);
    expect(can(roleToken("collaborator", { office: "manage" }), "office:browser")).toBe(true);
    expect(can(roleToken("collaborator", { crm: "manage" }), "office:browser")).toBe(false);
  });
});
