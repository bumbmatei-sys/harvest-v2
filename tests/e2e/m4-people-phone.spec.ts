import { unifiedNavOn } from "./helpers/unified-nav";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";

// Harvest Mobile M4a (4 Dec 2026): People, Organizations, their records and Pipelines on phones, from the founder's prototype (people.js) with
// approved kit items only (profile-block2 and list-block4 patterns on the shared record page, product-list5 chips, sheet6, button-group15,
// kpi-card1, dashboard-modal19). The default phone layout. Synthetic @example.invalid data and the local test database only.
// Screenshots go to M4_SHOTS (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.M4_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** Visible text under 12px (the Phase 0 audit's rule). */
const smallText = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim(), parent = node.parentElement;
    if (!text || !parent || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) continue;
    if (parseFloat(getComputedStyle(parent).fontSize) >= 11.95 || parent.closest("[data-phone-dock]")) continue;
    const box = parent.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || box.right <= 0 || box.left >= innerWidth || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    found.push(`${parent.tagName} "${text.slice(0, 24)}"`);
  }
  return found;
});
async function checkScreen(page: Page, name: string, { axe = true, dock = true }: { axe?: boolean; dock?: boolean } = {}) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/m4-${name}-390-${mode}.png` });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    // The phone dock (bottom tabs and page pills) is the shared M1 menu, audited by its own specs.
    expect.soft((await smallTouchTargets(page, { scope: dock ? "[data-shell-content]" : "body", heightOnly: true })), `${name} ${mode} targets under 44px`).toEqual([]);
    expect.soft(await smallText(page), `${name} ${mode} text under 12px`).toEqual([]);
    if (axe) {
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    }
  }
}

test("phone People, Organizations, records and Pipelines follow the prototype, light and dark", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // A message used without one of its values only shows as a console error (the dev overlay's red badge).
  page.on("console", (entry) => { if (entry.text().includes("FORMATTING_ERROR")) errors.push(entry.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  const hope = (await (await post(page, `${api}/companies`, { name: "Hope Church", domain: "hope.example.invalid" })).json()).id as string;
  expect((await post(page, `${api}/companies`, { name: "Mission Collective" })).ok()).toBe(true);
  const tag = randomUUID().slice(0, 6);
  const maria = (await (await post(page, `${api}/contacts`, { name: "Maria Ionescu", email: `maria-${tag}@example.invalid`, phone: "+40 700 123 456", companyId: hope, title: "Partner" })).json()).id as string;
  for (const name of ["Andrei Pop", "Daniel Stan", "Elena Radu"]) expect((await post(page, `${api}/contacts`, { name, email: `${name.split(" ")[0]!.toLowerCase()}-${tag}@example.invalid` })).ok()).toBe(true);
  const deal = (await (await post(page, `${api}/crm/deals`, { name: "Hope Church partnership", companyId: hope, contactId: maria, amount: "1200", expectedCloseDate: "2026-12-15" })).json()).id as string;
  expect((await post(page, `${api}/crm/deals`, { name: "Volunteer team", contactId: maria })).ok()).toBe(true);
  const main = page.locator("main");

  // People (founder rule, 5 Dec 2026): a 44px search with the round More and add buttons on its row, the views as chips, the count line, plain rows.
  await page.goto(`${root}/crm/people`);
  await expect(main.locator("[data-phone-count]")).toHaveText("4 people");
  expect((await main.getByRole("searchbox", { name: "Search people" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.locator("[data-phone-rows] li")).toHaveCount(4);
  await checkScreen(page, "people");
  // The round filter button shows that a filter is set: the primary border and accent fill of the toolbar's filter button (senior review, 5 Dec 2026).
  const filters = main.getByRole("button", { name: "Filters", exact: true });
  const ring = () => filters.evaluate((button) => {
    const probe = document.createElement("span");
    probe.style.borderColor = "var(--primary)"; probe.style.backgroundColor = "var(--accent)";
    document.body.append(probe);
    const want = getComputedStyle(probe), got = getComputedStyle(button, "::before");
    const result = { border: got.borderTopColor === want.borderTopColor, fill: got.backgroundColor === want.backgroundColor };
    probe.remove();
    return result;
  });
  if (unifiedNavOn) {
    // The unified phone keeps the filter in the list's sheet (R4, the navigation reference), whose button is the filter icon named "Filters" (founder,
    // 30 Dec 2026): no second filter button beside the search, a "Sort & filter" row in the sheet.
    await expect(main.locator("[data-list-filter]:visible")).toHaveCount(0);
    await expect(filters).toHaveCount(1);
    await expect(filters).toHaveAttribute("data-phone-more", "true");
    await main.locator("[data-phone-more]").click();
    await page.getByRole("button", { name: "Sort & filter" }).click();
    await page.getByRole("button", { name: "More filters" }).click();
  } else {
    await expect(filters).toHaveAttribute("data-round", "");
    await expect(filters).toHaveAttribute("data-active", "false");
    expect(await ring()).toEqual({ border: false, fill: false });
    await filters.click();
  }
  const panel = page.getByRole("dialog", { name: "Filters", exact: true });
  await panel.getByRole("option", { name: /^Email$/ }).click();
  await panel.getByLabel("Condition").selectOption("is_not_empty");
  await panel.getByRole("button", { name: "Show results", exact: true }).click();
  await expect(page).toHaveURL(/f=/);
  if (unifiedNavOn) await expect(main.locator("[data-list-filter]")).toHaveAttribute("data-active", "true");
  else {
    await expect(filters).toHaveAttribute("data-active", "true");
    await filters.blur();
    await expect.poll(ring).toEqual({ border: true, fill: true });
  }
  await checkScreen(page, "people-filtered");

  // A person: back in the header, "Person" in the title pill, a centred profile with the name, Email, Call and Note, then pill tabs.
  await main.locator("[data-phone-rows] a", { hasText: "Maria Ionescu" }).click();
  await expect(page).toHaveURL(new RegExp(`/crm/people/${maria}$`));
  await expect(page.locator("[data-phone-title]")).toHaveText("Person");
  // A title that fits is whole and in the middle of the screen, beside one or two buttons; a very long one is cut.
  // The text's own width is read (a range), since a third of a pixel too little already shows "…" while scrollWidth says it fits.
  const measured = () => page.locator("[data-title-words]").evaluate((words) => {
    const range = document.createRange(); range.selectNodeContents(words);
    const text = range.getBoundingClientRect(), box = words.getBoundingClientRect();
    return { short: text.width - box.width, off: Math.abs(box.x + box.width / 2 - window.innerWidth / 2) };
  });
  const name = (title: string) => page.evaluate((words) => {
    document.querySelector("[data-shell-content] [data-phone-heading]")!.setAttribute("data-phone-heading", words);
    const mark = document.createElement("i");
    document.querySelector("[data-shell-content]")!.append(mark); mark.remove();
  }, title);
  const size = page.viewportSize()!, buttons = page.locator("[data-shell-header-page] button");
  await expect(buttons).toHaveCount(1);
  for (const count of [1, 2]) {
    if (count === 2) await buttons.first().evaluate((button) => button.after(button.cloneNode(true)));
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: size.height });
      for (const title of ["Person", "Evening prayer"]) {
        await name(title);
        await expect(page.locator("[data-phone-title]")).toHaveText(title);
        await expect.poll(async () => (await measured()).short, { message: `${title} at ${width}, ${count} buttons: cut` }).toBeLessThanOrEqual(0.01);
        await expect.poll(async () => (await measured()).off, { message: `${title} at ${width}, ${count} buttons: off centre` }).toBeLessThanOrEqual(1);
      }
      await name("Evening prayer for the whole Grace Community Church family");
      await expect.poll(async () => (await measured()).short, { message: `long at ${width}, ${count} buttons` }).toBeGreaterThan(20);
    }
  }
  await buttons.nth(1).evaluate((button) => button.remove());
  await name("Person");
  await page.setViewportSize(size);
  await expect(page.locator("[data-phone-back]")).toBeVisible();
  await expect(main.getByRole("heading", { level: 1, name: "Maria Ionescu" })).toBeVisible();
  const actions = main.getByRole("group", { name: "Contact actions" });
  await expect(actions.locator("a, button")).toHaveText(["Email", "Call", "Note"]);
  const tabs = main.getByRole("navigation", { name: "Record sections" });
  // The owner sees the Giving tab too where fundraising is on (manual giving, 10 Dec 2026), as in the e2e environment.
  await expect(tabs.getByRole("button")).toHaveText(["Overview", "Activity", "Consent history", "Giving"]);
  await expect(main.locator('[data-record-region="profile"]')).toBeVisible();
  await expect(main.locator('[data-record-region="history"]')).toBeHidden();
  await checkScreen(page, "person");
  // Note opens Activity with the cursor in the note composer; Consent history shows the consent panel.
  await actions.getByRole("button", { name: "Note" }).click();
  await expect(tabs.getByRole("button", { name: "Activity" })).toHaveAttribute("aria-pressed", "true");
  await expect(main.locator('[data-record-region="profile"]')).toBeHidden();
  await expect(main.locator('[data-record-region="history"] textarea')).toBeFocused();
  await checkScreen(page, "person-activity");
  await tabs.getByRole("button", { name: "Consent history" }).click();
  await expect(main.getByText("No consent recorded")).toBeVisible();

  // Organizations and one organization.
  await page.goto(`${root}/crm/companies`);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 organizations");
  expect((await main.getByRole("searchbox", { name: "Search organizations" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await checkScreen(page, "organizations");
  await main.locator("[data-phone-rows] a", { hasText: "Hope Church" }).click();
  await expect(page.locator("[data-phone-title]")).toHaveText("Organization");
  await expect(main.getByRole("heading", { level: 1, name: "Hope Church" })).toBeVisible();
  await expect(main.getByRole("navigation", { name: "Record sections" }).getByRole("button")).toHaveText(["Overview", "Activity"]);
  await checkScreen(page, "organization");

  // Pipelines (no search on the page): the pipeline picker with the round add on its row, the stage chips with the filter sheet, the count line;
  // the board scrolls sideways inside itself.
  await page.goto(`${root}/crm/pipelines`);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 journey cards");
  expect(await phoneListOrderProblems(page, { lead: false })).toEqual([]);
  await expect(main.locator("[data-home-figure]")).toHaveCount(0); // no values or weighting on screen (founder, 13 Dec 2026)
  const stages = main.getByRole("navigation", { name: "Filter by stage" });
  await expect(stages.getByRole("button").first()).toHaveText("All");
  await checkScreen(page, "pipelines");
  await main.getByRole("button", { name: "Filter journey cards" }).click();
  const sheet = page.getByRole("dialog", { name: "Filter journey cards" });
  await sheet.getByLabel("View").selectOption("list");
  await sheet.getByRole("button", { name: "Show journey cards" }).click();
  await expect(page).toHaveURL(/mode=list/);
  await expect(main.getByRole("table", { name: "Journey cards" }).or(main.locator("table")).first()).toBeVisible();
  await page.goto(`${root}/crm/pipelines`);
  if (unifiedNavOn) await main.locator("[data-list-add]").first().evaluate((button) => (button as HTMLElement).click()); else await main.getByRole("button", { name: "Add journey card" }).click(); // unified: the header add is hidden, the blue button runs it
  await checkScreen(page, "new-deal", { dock: false });
  await page.keyboard.press("Escape");

  // A deal: its name under the header, Overview and Activity.
  await page.goto(`${root}/crm/deals/${deal}`);
  await expect(page.locator("[data-phone-title]")).toHaveText("Journey card");
  await expect(main.getByRole("heading", { level: 1, name: "Hope Church partnership" })).toBeVisible();
  await checkScreen(page, "deal");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.screenshot({ path: `${dir}/m4-deal-320-light.png` });
  await page.setViewportSize({ width: 390, height: 844 });

  // Create dialogs fill the screen with 44px fields; settings pages keep 44px controls.
  await page.goto(`${root}/crm/people?create=person`);
  await expect(page.getByRole("dialog")).toBeVisible();
  const box = (await page.getByRole("dialog").boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(389);
  await checkScreen(page, "new-person", { dock: false });
  await page.goto(`${root}/crm/settings/pipelines`);
  await expect(page.locator("[data-phone-title]").filter({ visible: true })).toHaveText("Stages");
  await checkScreen(page, "pipeline-settings");
  // Stages reorder by the drag handle (keyboard here) and the new order is saved.
  const stageRows = page.getByRole("list", { name: "Stages of Pipeline" }), first = stageRows.locator("[data-stage-row]").first();
  await expect(first).toContainText("New");
  await stageRows.getByRole("button", { name: "Drag New" }).focus();
  await page.keyboard.press("Space");
  await expect(page.locator('[id^="DndLiveRegion"]')).toContainText("New at position 1 of 6.");
  // The place is announced a moment (the next timer tick) before the arrow keys are listened to; no person is that fast, a test can be.
  await page.waitForTimeout(250);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[id^="DndLiveRegion"]')).toContainText("New at position 2 of 6.");
  // The list shows the new order at once; reload only when the save has answered.
  const saved = () => page.waitForResponse((response) => response.request().method() === "PUT" && /\/pipelines\/[^/]+\/stages$/.test(response.url()) && response.ok());
  let answered = saved();
  await page.keyboard.press("Space");
  await expect(first).toContainText("Contacted");
  await answered;
  await page.reload();
  await expect(first).toContainText("Contacted");
  await stageRows.getByRole("button", { name: "Actions for New" }).click();
  answered = saved();
  await page.getByRole("menuitem", { name: "Move up" }).click();
  await expect(first).toContainText("New");
  await answered;
  // Leaving at once after a move does not lose it: the save finishes without the page.
  await stageRows.getByRole("button", { name: "Actions for New" }).click();
  const sent = page.waitForRequest((request) => request.method() === "PUT" && request.url().endsWith("/stages"));
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await sent;
  await page.goto("about:blank");
  await expect.poll(async () => ((await (await page.request.get(`/api${root}/crm/pipelines`)).json()) as { stages: { name: string }[] }[])[0].stages[0].name).toBe("Contacted");
  await page.goto(`${root}/crm/settings/pipelines`);
  // A failed save puts the old order back and says so.
  await page.route("**/pipelines/*/stages", (route) => route.abort());
  await stageRows.getByRole("button", { name: "Actions for New" }).click();
  await page.getByRole("menuitem", { name: "Move up" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "connect" })).toBeVisible();
  await expect(first).toContainText("Contacted");
  await page.unroute("**/pipelines/*/stages");
  // Adding a stage is the phone's bottom sheet with a round close.
  await stageRows.getByRole("button", { name: "Add stage" }).click();
  await expect(page.locator('[data-slot="phone-sheet"]').getByLabel("Stage name")).toBeVisible();
  await page.screenshot({ path: `${dir}/m4-stage-form-390-light.png` });
  await page.locator("[data-sheet-dismiss]").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // At 320 a long pipeline name wraps inside its card and keeps its menu on screen.
  const renamed = "Synthetic partnership and outreach follow-up pipeline";
  await page.setViewportSize({ width: 320, height: 740 });
  await stageRows.getByRole("button", { name: "Actions for New" }).waitFor();
  await page.getByRole("button", { name: "Actions for Pipeline", exact: true }).click();
  await page.getByRole("menuitem", { name: "Rename pipeline" }).click();
  await page.getByRole("dialog").getByLabel("Pipeline name").fill(renamed);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const menu = page.getByRole("button", { name: `Actions for ${renamed}` });
  await expect(menu).toBeInViewport({ ratio: 1 });
  expect(await page.getByRole("list", { name: `Stages of ${renamed}` }).evaluate((list) => list.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${dir}/m4-stages-320-light.png` });
  await page.setViewportSize({ width: 390, height: 844 });

  // Desktop keeps the Studio Admin layout: no phone tabs, every record region side by side.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/crm/people/${maria}`);
  await expect(main.getByRole("navigation", { name: "Record sections" })).toBeHidden();
  await expect(main.locator('[data-record-region="history"]')).toBeVisible();
  await expect(main.locator('[data-record-region="profile"]')).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/m4-person-1440-${mode}.png` }); }
  // One desktop shot per changed page (light and dark), each without sideways scroll.
  const desktop: [string, string, (() => Promise<unknown>)?][] = [
    ["pipelines", "/crm/pipelines"], ["people", "/crm/people"], ["organizations", "/crm/companies"],
    ["organization", "/crm/companies", () => main.getByRole("link", { name: "Hope Church" }).first().click().then(() => expect(main.getByRole("heading", { level: 1, name: "Hope Church" })).toBeVisible())],
    ["deal", `/crm/deals/${deal}`], ["new-person", "/crm/people?create=person", () => expect(page.getByRole("dialog")).toBeVisible()],
    ["new-deal", "/crm/pipelines", () => main.getByRole("button", { name: "Add journey card" }).click()], ["pipeline-settings", "/crm/settings/pipelines"],
  ];
  for (const [name, path, open] of desktop) {
    await page.goto(`${root}${path}`);
    if (open) await open();
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `${name} desktop sideways scroll`).toBe(false);
    for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/m4-${name}-1440-${mode}.png` }); }
  }
  expect(errors).toEqual([]);
});
