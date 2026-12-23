import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Play } from "lucide-react";
import { FeatureCard, FundraiserCard, MediaCard } from "../../src/components/cards/media-cards";
import { CardRow, CardRows, RowIcon } from "../../src/components/cards/rows";

const links = (html: string) => (html.match(/<a\b/g) ?? []).length;

describe("page cards", () => {
  it("gives a card one link, on its title, and keeps its own button apart", () => {
    const html = renderToStaticMarkup(createElement(MediaCard, { seed: "1", title: "Christmas Eve service", link: { href: "/l/hope/events/eve" }, action: createElement("button", null, "Going") }));
    expect(links(html)).toBe(1);
    expect(html).toMatch(/<h3[^>]*><a [^>]*href="\/l\/hope\/events\/eve"/);
    expect(html).toContain("data-calm-cover");
  });
  it("uses the record's own picture when there is one", () => {
    const html = renderToStaticMarkup(createElement(FeatureCard, { seed: "1", picture: "/@hope/banner", title: "A new boat" }));
    expect(html).toContain('src="/@hope/banner"');
    expect(html).not.toContain("data-calm-cover");
    expect(links(html)).toBe(0);
  });
  it("makes a card or row with no button one link from edge to edge", () => {
    const card = renderToStaticMarkup(createElement(MediaCard, { seed: "1", title: "Foundations", link: { href: "/c/x" } }));
    expect(card).toMatch(/^<a [^>]*href="\/c\/x"/);
    const row = renderToStaticMarkup(createElement(CardRows, null, createElement(CardRow, { title: "Sunday", link: { href: "/x" } })));
    expect(row).toMatch(/<li[^>]*><a [^>]*min-h-14/);
    expect(links(card) + links(row)).toBe(2);
  });
  it("shows a fundraiser's amount only from five supporters", () => {
    const card = (supporters: number) => renderToStaticMarkup(createElement(FundraiserCard, { seed: "1", title: "A boat", supporters, percent: 64, amount: "€3,200 of €5,000", amountLabel: "64%" }));
    expect(card(4)).not.toContain("3,200");
    expect(card(4)).not.toContain("progressbar");
    expect(card(5)).toContain("3,200");
    expect(card(5)).toContain("progressbar");
  });
  it("puts a chevron only on a row that goes somewhere and has no button", () => {
    const row = (more: object) => renderToStaticMarkup(createElement(CardRows, null, createElement(CardRow, { title: "Sunday", lead: createElement(RowIcon, { icon: Play, tone: "rose" }), ...more })));
    expect(row({})).not.toContain("chevron-right");
    expect(row({ link: { href: "/x" } })).toContain("chevron-right");
    expect(row({ link: { href: "/x" }, action: createElement("button", null, "Give") })).not.toContain("chevron-right");
  });
});
