import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import type { PublicLanding } from "../../src/lib/catalog-landing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, back() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("next-intl/server", () => ({ getTranslations: async (namespace: string) => createTranslator({ locale: "en", messages: messages as never, namespace: namespace as never }) }));
const { CoursePage } = await import("../../src/components/catalog/course-page/course-page");

const ministry = "11111111-1111-4111-8111-111111111111";
const landing: PublicLanding = { slug: "first-steps", title: "First steps", summary: "", kind: "course", host: "Hope Church", author: null, included: [], faq: [], reviews: [],
  rating: { average: null, count: 0 }, about: { heading: "", body: "", photo: false }, cta: { quote: "" }, stats: { modules: 0, lessons: 0, files: 0 } } as unknown as PublicLanding;
/** As the server and the page fill them: both the author and the line shown, or neither. */
const draw = async (chosen: boolean) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages: messages as never, timeZone: "UTC", children: null } as never,
  await CoursePage({ slug: "first-steps", landing: { ...landing, ...(chosen ? { author: { tenantId: ministry, id: "a1", name: "Anna Meyer" }, shownAuthor: { name: "Anna Meyer", line: null, photoSrc: null, href: "/courses/first-steps/author" } } : {}) }, lessons: [], hasCover: false, price: "free", more: [], link: "https://example.test/", backHref: "/discover", action: null })));

describe("the ministry's name on a course page", () => {
  it("links to the ministry's page once an author said yes and is chosen, beside the teacher's own page", async () => {
    const html = await draw(true);
    expect(html.match(new RegExp(`href="/creators/${ministry}"`, "g"))).toHaveLength(2);
    expect(html).toContain('href="/courses/first-steps/author"');
  });
  it("is plain words until then", async () => {
    const html = await draw(false);
    expect(html).toContain("Course by Hope Church");
    expect(html).not.toContain("/creators/");
    expect(html).not.toContain("data-course-teacher");
  });
});
