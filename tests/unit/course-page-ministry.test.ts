import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import type { PublicLanding } from "../../src/lib/catalog-landing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, back() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("next-intl/server", () => ({ getTranslations: async (namespace: string) => createTranslator({ locale: "en", messages: messages as never, namespace: namespace as never }) }));
const { CoursePage } = await import("../../src/components/catalog/course-page/course-page");

const landing: PublicLanding = { slug: "first-steps", title: "First steps", summary: "", kind: "course", host: "Hope Church", author: null, included: [], faq: [], reviews: [],
  rating: { average: null, count: 0 }, about: { heading: "", body: "", photo: false }, cta: { quote: "" }, stats: { modules: 0, lessons: 0, files: 0 } } as unknown as PublicLanding;
const draw = async (author: PublicLanding["author"]) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages: messages as never, timeZone: "UTC", children: null } as never,
  await CoursePage({ slug: "first-steps", landing: { ...landing, author }, lessons: [], hasCover: false, price: "free", more: [], link: "https://example.test/", backHref: "/discover", action: null })));

describe("the ministry's name on a course page", () => {
  it("links to the ministry's page where it has a public one, also with no teacher chosen", async () => {
    const html = await draw({ tenantId: "11111111-1111-4111-8111-111111111111", id: "a1", name: "Anna Meyer" });
    expect(html.match(/href="\/creators\/11111111-1111-4111-8111-111111111111"/g)).toHaveLength(2);
    expect(html).not.toContain("data-course-teacher");
  });
  it("is plain words where there is none", async () => {
    const html = await draw(null);
    expect(html).toContain("Course by Hope Church");
    expect(html).not.toContain("/creators/");
  });
});
