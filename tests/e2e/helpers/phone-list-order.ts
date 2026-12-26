import type { Page } from "@playwright/test";

type Box = { top: number; bottom: number; left: number; right: number; middle: number };

/**
 * The phone list header order (founder rule, 5 Dec 2026; `PhoneListHead`): the boxes of the visible places in the page's header, top to bottom
 * `lead` (the search, a pill), `actions` (+ and More, on the search row), `chips` (with the filter button at the right edge, under +), `count`. Returns the problems found as short lines (empty when the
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
    // The drawn pill or circle: the ::before inside an element (the search's slot, a round button), its corner radius and height.
    const drawn = (element: Element | undefined) => {
      if (!element) return null;
      const before = getComputedStyle(element, "::before"), height = element.getBoundingClientRect().height - parseFloat(before.top) - parseFloat(before.bottom);
      return { radius: parseFloat(before.borderTopLeftRadius), height, hit: element.getBoundingClientRect().height };
    };
    const visible = (selector: string) => [...head.querySelectorAll(selector)].find((item) => item.getClientRects().length > 0);
    const field = visible('[data-phone-slot="lead"] :is([data-slot="input-group"], [data-slot="input"][type="search"])');
    const search = field ? drawn(field.closest('[data-phone-slot="lead"]') ?? undefined) : null;
    const actionButtons = [...head.querySelectorAll('[data-phone-slot="actions"] [data-round], [data-phone-slot="actions"][data-round]')].filter((item) => item.getClientRects().length > 0);
    const add = drawn(actionButtons.at(-1));
    // The count line is its own place below the chips, or (People list, 17 Dec 2026) the count at the end of the chip row.
    const countEl = [...head.querySelectorAll("[data-phone-count]")].find((item) => item.getClientRects().length > 0);
    const countInChips = !!countEl?.closest('[data-phone-slot="chips-end"]');
    const count = box("count") ?? (countEl ? (() => { const r = countEl.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, middle: r.top + r.height / 2 }; })() : null);
    const counts = head.querySelectorAll("[data-phone-count]").length;
    const countSpoken = !!countEl && !countEl.closest('[aria-hidden="true"]') && getComputedStyle(countEl).visibility !== "hidden";
    return { counts, countSpoken, lead: box("lead"), actions: box("actions"), chips: box("chips"), chipsEnd: box("chips-end"), title: box("title"), unified: !!document.querySelector("[data-unified-phone]"), count, countInChips, search, add };
  });
  const problems: string[] = [];
  const above = (name: string, a: Box | null, b: Box | null, bName: string) => { if (a && b && a.bottom > b.top + 0.5) problems.push(`${name} is not above ${bName}`); };
  if (boxes.unified) {
    // Unified menu (founder's People reference, 18 Dec 2026), top to bottom: the search with the filter button inside it and the ••• on its right, the chips, then the content. No add button in the header.
    if (lead && !boxes.lead) problems.push("no search");
    if (chips && !boxes.chips) problems.push("no chips");
    if (boxes.lead && boxes.actions) {
      if (boxes.actions.middle < boxes.lead.top || boxes.actions.middle > boxes.lead.bottom) problems.push("the ••• is not on the search row");
      if (boxes.actions.left < boxes.lead.right - 0.5) problems.push("the ••• is not right of the search");
    }
    if (boxes.lead && boxes.chipsEnd && (boxes.chipsEnd.middle < boxes.lead.top || boxes.chipsEnd.middle > boxes.lead.bottom || boxes.chipsEnd.right > boxes.lead.right + 0.5)) problems.push("the filter button is not inside the search field");
    if (boxes.search) {
      if (Math.abs(boxes.search.height - 45) > 1.5 && boxes.search.height < 38) problems.push(`the search is ${boxes.search.height}px tall`);
      if (boxes.search.hit < 43.5) problems.push("the search tap target is under 44px");
    }
    above("search", boxes.lead, boxes.chips, "chips");
    // The result count is for screen readers only (the navigation reference draws none beside the chips): it stays in the page at 1px.
    if (boxes.counts > 0 && !boxes.countSpoken) problems.push("the count is gone from the accessibility tree");
    if (boxes.count && boxes.count.right - boxes.count.left > 1.5) problems.push("the count is drawn beside the chips");
    return problems;
  }
  if (lead && !boxes.lead) problems.push("no search");
  if (chips && !boxes.chips) problems.push("no chips");
  if (!boxes.count) problems.push("no count line");
  if (boxes.lead && boxes.actions) {
    if (boxes.actions.middle < boxes.lead.top || boxes.actions.middle > boxes.lead.bottom) problems.push("+ and More are not on the search row");
    if (boxes.actions.left < boxes.lead.right - 0.5) problems.push("+ and More are not right of the search");
  }
  // The search is a pill the height of the + button, inside a 44px tap target (founder, 5 Dec 2026).
  if (boxes.search) {
    if (boxes.search.radius < boxes.search.height / 2 - 0.5) problems.push("the search is not a pill");
    if (boxes.search.hit < 43.5) problems.push("the search tap target is under 44px");
    if (boxes.add && Math.abs(boxes.search.height - boxes.add.height) > 1) problems.push(`the search is ${boxes.search.height}px tall, the + button ${boxes.add.height}px`);
  }
  // The round filter button at the end of the pill row lines up with the + button's right edge, not under More.
  if (boxes.actions && boxes.chipsEnd && Math.abs(boxes.chipsEnd.right - boxes.actions.right) > 0.5) problems.push("the filter button is not under the + button");
  above("search", boxes.lead, boxes.chips, "chips");
  above("search", boxes.lead, boxes.count, "count");
  above("actions", boxes.actions, boxes.chips, "chips");
  above("actions", boxes.actions, boxes.count, "count");
  if (boxes.countInChips) {
    if (boxes.chips && boxes.count && Math.abs(boxes.count.middle - boxes.chips.middle) > boxes.chips.bottom - boxes.chips.top) problems.push("the count is not in the chip row");
  } else above("chips", boxes.chips, boxes.count, "count");
  return problems;
}
