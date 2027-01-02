import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MinistryHost } from "../../src/components/public-ministry/ministry-host";

it("marks a ministry without a logo with a whole first character, also when it is an emoji", () => {
  const drawn = (name: string) => /aria-hidden="true"[^>]*>([^<]*)</.exec(renderToStaticMarkup(createElement(MinistryHost, { name, logoUrl: null })))?.[1];
  expect(drawn("👩‍👩‍👧 Family Church")).toBe("👩‍👩‍👧");
  expect(drawn("grace")).toBe("G");
  expect(drawn("ßeta Fellowship")).toBe("S");
});
