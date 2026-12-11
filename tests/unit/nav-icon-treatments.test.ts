import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Compass, LibraryBig, ListChecks, PenLine, UsersRound, type LucideIcon } from "lucide-react";
import { freeRail, freeTabs, navEntries, phoneTabs } from "@/lib/navigation";
import { NavIcon } from "@/components/phone-nav/nav-icon";

// Every icon the phone tabs, section menus and page pills can show: the navigation registry, the free app's tabs and pages, and the view pills.
const registry = new Set<LucideIcon>([
  ...navEntries.map((entry) => entry.icon as LucideIcon), ...phoneTabs.map((tab) => tab.icon), ...freeRail.map((item) => item.icon),
  ...freeTabs.flatMap((tab) => [tab.icon, ...tab.sections.flatMap((section) => section.pages.map((page) => page.icon))]),
  Compass, ListChecks, PenLine, LibraryBig, UsersRound,
]);
const name = (icon: LucideIcon) => icon.displayName ?? "?";
const render = (icon: LucideIcon, active: boolean, strokeWidth?: number) => renderToStaticMarkup(createElement(NavIcon, { icon, active, strokeWidth }));
const svgAttr = (markup: string, attr: string) => markup.match(new RegExp(`^<svg[^>]*\\s${attr}="([^"]*)"`))?.[1];

describe("open-state nav icons (founder, 11 Dec 2026: outline, never filled)", () => {
  it("covers the whole registry", () => expect(registry.size).toBeGreaterThan(60));

  it("draws every registry icon, open or closed, as the same outline icon with no fill", () => {
    for (const icon of registry) {
      const open = render(icon, true), closed = render(icon, false);
      for (const markup of [open, closed]) {
        expect(svgAttr(markup, "fill"), name(icon)).toBe("none");
        expect(markup, `${name(icon)} has a fill opacity`).not.toMatch(/fill-opacity|fillOpacity/);
      }
      // No swaps or added fills: both draw exactly the plain lucide outline icon's shapes (a few, such as Palette's paint dots, are lucide's own).
      const shapes = (markup: string) => markup.replace(/^<svg[^>]*>/, "");
      const plain = shapes(renderToStaticMarkup(createElement(icon)));
      expect(shapes(open), name(icon)).toBe(plain);
      expect(shapes(closed), name(icon)).toBe(plain);
      expect(svgAttr(open, "data-nav-icon")).toBe("open");
      expect(svgAttr(closed, "data-nav-icon")).toBe("closed");
    }
  });

  it("gives the open icon one slightly heavier stroke, the same for every icon", () => {
    for (const icon of registry) {
      expect(svgAttr(render(icon, false), "stroke-width"), name(icon)).toBe("2");
      expect(svgAttr(render(icon, true), "stroke-width"), name(icon)).toBe("2.25");
    }
    expect(svgAttr(render(PenLine, true, 1.7), "stroke-width")).toBe("1.95");
    expect(svgAttr(render(PenLine, false, 1.7), "stroke-width")).toBe("1.7");
  });
});
