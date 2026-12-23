import { describe, expect, it } from "vitest";
import { emailColors as K } from "../../src/lib/email/email-theme-registry";
import { contrast, readable, renderEmail, tint } from "../../src/lib/email/render";
import { type EmailDocument } from "../../src/lib/email/blocks";

// The ministry name and every other brand-coloured text must read on the light card and, in a dark-mode mail client, on the dark one.
const brands = ["#1f4d3a", "#0b1f4d", "#000000", "#7a0c2e", "#ffd54f", "#ffffff", "#2f80ed"];

describe("brand colours in newsletter emails", () => {
  it.each(brands)("%s reads in light and dark", (primary) => {
    for (const background of [K.white, tint(primary, 0.9), K.darkCard, K.darkPanel]) expect(contrast(readable(primary, background), background)).toBeGreaterThanOrEqual(4.5);
    const doc = { brand: { primary, accent: primary, canvas: "#f4f1ea", font: "helvetica", buttonStyle: "outline", buttonRadius: "rounded", logoUrl: "", address: "1 Example Street" },
      blocks: [{ id: "h", type: "header", title: "Grace Community Church", showLogo: false, align: "left" }] } as unknown as EmailDocument;
    const { html } = renderEmail(doc, { unsubscribe: "https://example.org/u", ministryName: "Grace Community Church" });
    const light = /class="em-brand" style="[^"]*[;"]color:(#[0-9a-f]{6})/.exec(html)![1];
    const dark = /\.em-brand\{color:(#[0-9a-f]{6})!important\}/.exec(html)![1];
    expect(contrast(light, K.white)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, K.darkCard)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(K.darkMuted, K.darkCard)).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps a colour that already reads", () => expect(readable(K.defaultPrimary, K.white)).toBe(K.defaultPrimary));
});

describe("a stored email without its brand details", () => {
  it("renders with the plain defaults instead of failing", () => {
    const doc = { version: 2, blocks: [{ id: "h", type: "header", title: "Grace Community Church", showLogo: true, align: "left" }] } as unknown as EmailDocument;
    expect(renderEmail(doc, { unsubscribe: "https://example.org/u" }).html).toContain("Grace Community Church");
  });
});
