import type { Page } from "@playwright/test";

type Box = { top: number; bottom: number; left: number; right: number; middle: number };

/**
 * The phone list header order (founder rule, 5 Dec 2026; `PhoneListHead`): the boxes of the visible places in the page's header, top to bottom
 * `lead` (the search), `actions` (+ and More, on the search row), `chips` (with the filter button at the right edge, under +), `count`. Returns the problems found as short lines (empty when the
 * order holds), so a spec can `expect(...).toEqual([])`. `lead: false` checks a screen without a search (its actions still come first).
 */
export async function phoneListOrderProblems(page: Page, { lead = true, chips = true }: { lead?: boolean; chips?: boolean } = {}) {
  const boxes = await page.locator("main [data-phone-list-head]").first().evaluate((head) => {
    const box = (slot: string) => {
      const element = [...head.querySelectorAll(`[data-phone-slot="${slot}"]`)].find((item) => item.getClientRects().length > 0);
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, middle: r.top + r.height / 2 };
    };
    return { lead: box("lead"), actions: box("actions"), chips: box("chips"), chipsEnd: box("chips-end"), count: box("count") };
  });
  const problems: string[] = [];
  const above = (name: string, a: Box | null, b: Box | null, bName: string) => { if (a && b && a.bottom > b.top + 0.5) problems.push(`${name} is not above ${bName}`); };
  if (lead && !boxes.lead) problems.push("no search");
  if (chips && !boxes.chips) problems.push("no chips");
  if (!boxes.count) problems.push("no count line");
  if (boxes.lead && boxes.actions) {
    if (boxes.actions.middle < boxes.lead.top || boxes.actions.middle > boxes.lead.bottom) problems.push("+ and More are not on the search row");
    if (boxes.actions.left < boxes.lead.right - 0.5) problems.push("+ and More are not right of the search");
  }
  // The round filter button at the end of the pill row lines up with the + button's right edge, not under More.
  if (boxes.actions && boxes.chipsEnd && Math.abs(boxes.chipsEnd.right - boxes.actions.right) > 0.5) problems.push("the filter button is not under the + button");
  above("search", boxes.lead, boxes.chips, "chips");
  above("search", boxes.lead, boxes.count, "count");
  above("actions", boxes.actions, boxes.chips, "chips");
  above("actions", boxes.actions, boxes.count, "count");
  above("chips", boxes.chips, boxes.count, "count");
  return problems;
}
