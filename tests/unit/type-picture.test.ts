import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { campaignTypes } from "../../src/lib/campaigns";
import { TypePicture } from "../../src/components/campaigns/type-picture";
import { typePictureShapes } from "../../src/components/campaigns/type-picture-shapes";
import { TypeCards } from "../../src/components/campaigns/type-cards";
import { TYPE_PICTURE_STYLES } from "../../src/lib/theme-registry";

const render = (element: ReactElement) => renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages, children: element }));
const ids = (html: string) => [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]!);

describe("project type pictures", () => {
  it("draws one decorative picture for every type, each its own", () => {
    expect(new Set(Object.values(typePictureShapes)).size).toBe(campaignTypes.length);
    for (const type of campaignTypes) {
      const html = render(h(TypePicture, { type }));
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain(`data-type-picture="${type}"`);
      expect(html).toContain('preserveAspectRatio="xMidYMid meet"');
      expect(html).not.toMatch(/<image|href=|~/);
      // Every reference inside the picture points at an id of the same use.
      for (const [, ref] of html.matchAll(/url\(#([^)]+)\)/g)) expect(ids(html)).toContain(ref);
    }
  });
  it("keeps ids apart when the same picture appears twice", () => {
    const all = ids(render(h("div", null, h(TypePicture, { type: "conference" }), h(TypePicture, { type: "conference" }))));
    expect(all.length).toBeGreaterThan(2);
    expect(new Set(all).size).toBe(all.length);
  });
  it("takes every colour from the light and dark values in the theme registry", () => {
    const [light, dark] = TYPE_PICTURE_STYLES.split("\n");
    for (const shape of Object.values(typePictureShapes)) for (const [, name] of shape.matchAll(/var\((--tp\d+)\)/g)) {
      expect(light).toContain(`${name}:`);
      expect(dark).toContain(`${name}:`);
    }
  });
  it("puts the picture and the name on every type card", () => {
    const html = render(h(TypeCards, { value: "conference", onPick: () => {}, labelledBy: "x" }));
    expect(html.match(/role="radio"/g)).toHaveLength(campaignTypes.length);
    expect(html.match(/data-type-picture=/g)).toHaveLength(campaignTypes.length);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Something else");
    // Only phrasing content inside each button.
    expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<div/s);
  });
});
