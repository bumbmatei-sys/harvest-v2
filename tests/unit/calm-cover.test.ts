import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalmCover, calmCoverVariant } from "../../src/components/cards/calm-cover";
import { CALM_COVERS } from "../../src/lib/theme-registry";

describe("calm cover", () => {
  const ids = Array.from({ length: 40 }, (_, at) => `00000000-0000-4000-8000-${String(at).padStart(12, "0")}`);
  it("gives a record the same landscape every time, and records all four", () => {
    for (const id of ids) expect(calmCoverVariant(id)).toBe(calmCoverVariant(id));
    expect(new Set(ids.map(calmCoverVariant))).toEqual(new Set(Object.keys(CALM_COVERS)));
  });
  it("is decorative, holds only sky, light and land, and takes a variant by hand", () => {
    const html = renderToStaticMarkup(createElement(CalmCover, { seed: ids[0], variant: "green" }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('data-calm-cover="green"');
    expect([...html.matchAll(/<(rect|path|circle|image|text)\b/g)].map((found) => found[1])).toEqual(["rect", "rect", "path", "path", "path", "path"]);
  });
  it("keeps two covers on one page apart", () => {
    const html = renderToStaticMarkup(createElement("div", null, createElement(CalmCover, { seed: ids[0] }), createElement(CalmCover, { seed: ids[1] })));
    const made = [...html.matchAll(/ id="([^"]+)"/g)].map((found) => found[1]);
    expect(new Set(made).size).toBe(made.length);
  });
});
