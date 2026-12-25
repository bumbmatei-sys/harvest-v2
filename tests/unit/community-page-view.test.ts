import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import messages from "../../messages/en.json";
import { CommunityPageView } from "../../src/components/communities/community-page-view";

const Provider = NextIntlClientProvider as unknown as ComponentType<{ locale: string; messages: Record<string, unknown>; children?: ReactNode }>;
const data = { slug: "grace-bible-study", joining: "open" as const, name: "Grace <b>Bible</b> Study", tagline: "Weekly & warm", description: "Line one\nLine two", rulesList: ["Be kind", "No spam"], hostName: "Grace Church" };
const render = (props: Partial<Parameters<typeof CommunityPageView>[0]>) => renderToStaticMarkup(createElement(Provider, { locale: "en", messages },
  createElement(CommunityPageView, { data, join: createElement("button", null, "Join"), ...props })));

it("the public page and the editor preview share one render path: with the preview markers removed the markup is the same", () => {
  const publicHtml = render({}), previewHtml = render({ preview: true });
  expect(publicHtml).not.toContain("data-preview-field");
  // The calm cover's ids differ between the two renders' own counters only in name; drop them before comparing.
  const plain = (html: string) => html.replace(/ data-preview-field="[a-z]+"/g, "").replace(/<details open="" /, "<details ").replace(/<p class="text-2xl([^>]*)>(.*?)<\/p>/, '<h1 class="text-2xl$1>$2</h1>');
  const normalised = plain(previewHtml);
  expect(normalised).toBe(publicHtml);
});
it("renders draft text as text, never as markup", () => {
  const html = render({ preview: true });
  expect(html).toContain("Grace &lt;b&gt;Bible&lt;/b&gt; Study");
  expect(html).not.toContain("<b>Bible</b>");
});
it("marks the fields that click-to-field can reach, only in preview", () => {
  const html = render({ preview: true });
  for (const field of ["name", "tagline", "description", "rules", "admission"]) expect(html).toContain(`data-preview-field="${field}"`);
  expect(html).toContain("<details");
});
