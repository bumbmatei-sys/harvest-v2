import { mkdir } from "node:fs/promises";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M1 (1 Dec 2026): the phone menu from the founder's prototype, built from the approved kit items. It is the default phone
// layout (founder approval, 4 Dec 2026); HARVEST_PHONE_MENU=disabled is the emergency off switch. Screenshots at 390 and 1440 wide, light and dark, go to audit-shots/
// (CI uploads them as an artifact). Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function shots(page: Page, name: string, widths: readonly number[] = [390, 1440]) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await settleForAxe(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} ${width} overflow`).toBe(true);
      await page.screenshot({ path: `${dir}/phone-menu-${name}-${width}-${mode}.png` });
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}

test("phone menu: bottom tabs, section and page pills, create menu and the hold menu", async ({ page }) => {
  // The earlier menu's tabs and page pill row. With the unified menu the same ground (bottom bar, top row, hold menu, 44px targets, 360px names, axe, light and dark)
  // is covered by unified-nav-phone.spec.ts; HARVEST_UNIFIED_NAV=disabled runs this test.
  test.skip(unifiedNavOn, "the unified phone menu has no page pill row");
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;

  // The phone menu is the default phone layout: no cookie or flag, and no breadcrumb or sidebar toggle in the top bar.
  await page.goto(`${root}/crm/people`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toBeVisible();
  await expect(page.locator("[data-shell-header]").getByRole("navigation", { name: "breadcrumb" })).toBeHidden();
  await expect(page.locator("[data-shell-header]").getByRole("button", { name: "Toggle Sidebar" })).toBeHidden();
  const tabs = page.getByRole("navigation", { name: "Main menu" });
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
  // The top pills are the prototype's: text only, each from its text width plus an equal share (founder, 4 Dec 2026), all visible at 390 without scrolling.
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link", { name: "CRM" })).toHaveAttribute("aria-current", "page");
  await expect(sections.getByRole("link")).toHaveText(["CRM", "Connect", "Giving"]);
  await expect(sections.locator("svg")).toHaveCount(0);
  expect(await sections.locator("ul").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  // No phone page shows its title (founder, 4 Dec 2026): the section pill and the page pill say where you are. The h1 stays for screen readers
  // (visually hidden). A list page's header (founder rule, 5 Dec 2026) reads: the search with the round More and add buttons on its row, the
  // chips, then the count line.
  const title = page.locator("main h1").first();
  await expect(title).toHaveText(/People/);
  expect(await title.evaluate((el) => ({ width: el.getBoundingClientRect().width, clip: getComputedStyle(el).clip }))).toEqual({ width: 1, clip: "rect(0px, 0px, 0px, 0px)" });
  const count = page.locator("main [data-phone-count]");
  await expect(count).toBeVisible();
  expect(await phoneListOrderProblems(page)).toEqual([]);
  const middle = async (locator: Locator) => { const box = (await locator.boundingBox())!; return box.y + box.height / 2; };
  const listSearch = page.locator("main").getByRole("searchbox", { name: "Search people" });
  for (const button of [page.getByRole("button", { name: "More actions" }), page.locator("main [data-list-actions] a:visible, main [data-list-actions] button:visible").last()]) {
    expect(Math.abs(await middle(button) - await middle(listSearch)), "round action on the search row").toBeLessThan(12);
  }
  // Nothing visible sits above the search in the page content.
  const firstTop = await page.locator("[data-shell-content]").evaluate((root) => Math.min(...[...root.querySelectorAll("a, button, input, p, nav")]
    .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).clip !== "rect(0px, 0px, 0px, 0px)" && !el.closest("[data-phone-dock]")).map((el) => el.getBoundingClientRect().top)));
  expect(Math.abs(firstTop - (await listSearch.boundingBox())!.y), "the search is at the top").toBeLessThan(8);
  // A line under the title is hidden on phones unless it is marked data-phone-keep (a consent or privacy line must stay visible).
  const underTitle = await title.evaluate((h1) => ["", "keep"].map((mark) => {
    const line = document.createElement("p"); line.textContent = "Synthetic line"; if (mark) line.dataset.phoneKeep = "";
    h1.after(line); const shown = getComputedStyle(line).display !== "none"; line.remove(); return shown;
  }));
  expect(underTitle).toEqual([false, true]);
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.locator("[data-list-privacy]")).toBeVisible();
  await page.keyboard.press("Escape");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
  // Open and closed tabs and pages draw the same outline icon with no fill (founder, 11 Dec 2026; Eden: an outline icon on a soft rounded background).
  // The open one only gets a slightly heavier stroke; its soft selection pill (the tab's inner pill, the page pill itself) carries the open state.
  const iconFill = (link: Locator) => link.locator("svg").evaluate((svg) => ({ kind: svg.getAttribute("data-nav-icon"), fill: getComputedStyle(svg).fill, opacity: getComputedStyle(svg).fillOpacity }));
  const selection = (link: Locator) => link.evaluate((el) => [el, ...el.querySelectorAll("span")].some((node) => { const bg = getComputedStyle(node).backgroundColor; return bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent"; }));
  for (const open of [tabs.getByRole("link", { name: "People" }), pages.getByRole("link", { name: "People" })]) {
    expect(await iconFill(open)).toEqual({ kind: "open", fill: "none", opacity: "1" });
    expect(await selection(open)).toBe(true);
  }
  for (const closed of [tabs.getByRole("link", { name: "Publish" }), pages.getByRole("link", { name: "Organizations" })]) {
    expect(await iconFill(closed)).toEqual({ kind: "closed", fill: "none", opacity: "1" });
    expect(await selection(closed)).toBe(false);
  }
  // Every tab and pill is a 44px target or larger. The prototype's 32px section segments and 34px page buttons keep their size and reach 44px
  // through an invisible extension, so the check hits the element 21px above and below its centre.
  for (const link of await page.locator("[data-phone-dock] a, [data-phone-sections] a, [data-phone-create], [data-phone-notifications], [data-phone-search], [data-phone-account] button").all()) {
    const reach = await link.evaluate((el) => {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const box = el.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
      return [y - 21.5, y + 21.5].every((at) => { const hit = document.elementFromPoint(x, at); return hit === el || el.contains(hit); }) && box.width >= 44;
    });
    expect(reach, await link.getAttribute("href") ?? "create").toBe(true);
  }
  // FA-1 (founder approval, 11-12 Dec 2026): a 44px section bar with the prototype's 32px segments 6px inside it, and a 44px page pill with 34px
  // buttons. The page pills start at the left edge of the dock (they were centred before).
  const bar = await page.locator("[data-phone-sections] ul").boundingBox(), segment = await page.locator("[data-phone-sections] a[aria-current=page]").boundingBox();
  expect([bar?.height, segment?.height, segment && bar && segment.y - bar.y]).toEqual([44, 32, 6]);
  expect((await page.locator("[data-phone-pages]").boundingBox())?.height).toBe(44);
  expect((await page.locator("[data-phone-pages] a[aria-current=page]").boundingBox())?.height).toBe(34);
  expect(Math.abs((await page.locator("[data-phone-pages]").boundingBox())!.x - (await page.locator("[data-phone-tabs]").boundingBox())!.x), "page pills start at the left").toBeLessThanOrEqual(1);
  // The phone header is the prototype's top bar: avatar (profile menu), the section pills, the round bell (founder, 10 Dec 2026) and search; no
  // breadcrumb or sidebar trigger.
  const header = page.locator("[data-shell-header]");
  await expect(header.locator("[data-phone-sections]")).toBeVisible();
  await expect(header.getByRole("navigation", { name: /breadcrumb/i })).toBeHidden();
  await expect(header.getByRole("button", { name: /^notifications/i })).toHaveCount(1);
  await expect(header.locator("[data-phone-notifications]")).toBeVisible();
  await expect(header.getByRole("button", { name: "Toggle Sidebar" })).toBeHidden();
  await header.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menuitem", { name: "Settings", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await header.getByRole("button", { name: "Search Harvest" }).click();
  const search = page.getByRole("dialog", { name: "Search Harvest" });
  await search.getByRole("searchbox", { name: "Search Harvest" }).fill("organiz");
  await expect(search.getByRole("link", { name: "Organizations" })).toHaveAttribute("href", `${root}/crm/companies`);
  await search.getByRole("searchbox", { name: "Search Harvest" }).fill("zzz");
  await expect(search.getByRole("status")).toContainText("No pages match");
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  // At 360px every section pill shows its whole label (long rows scroll inside the bar instead of squeezing).
  await page.setViewportSize({ width: 360, height: 780 });
  for (const pill of await page.locator("[data-phone-sections] a > span").all()) {
    expect(await pill.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), await pill.textContent() ?? "section").toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // The last row of the page is not hidden behind the dock.
  const reserve = await page.locator("[data-shell-content]").evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingBottom));
  const dock = await page.locator("[data-phone-dock]").evaluate((el) => el.getBoundingClientRect().height);
  expect(reserve).toBeGreaterThanOrEqual(dock - 1);
  await shots(page, "people");

  // A page pill moves within the section; the tab stays.
  await pages.getByRole("link", { name: "Organizations" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/companies$`));
  await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Organizations" })).toHaveAttribute("aria-current", "page");
  // The section pill always names the sections, on feature pages too (founder, 4 Dec 2026); the page pill names the open page. The longest names
  // fit at 360px without truncating, with text no smaller than 12px.
  const segments = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
  await expect(segments).toHaveText(["CRM", "Connect", "Giving"]);
  await expect(segments.first()).toHaveAttribute("aria-current", "page");
  await page.setViewportSize({ width: 360, height: 800 });
  const fit = await segments.evaluateAll((links) => links.map((link) => { const text = link.querySelector("span.truncate")!; return { cut: text.scrollWidth > text.clientWidth, size: parseFloat(getComputedStyle(text).fontSize) }; }));
  expect(fit.every((item) => !item.cut && item.size >= 12), JSON.stringify(fit)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  const organizations = page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Organizations" });
  expect(await iconFill(organizations)).toEqual({ kind: "open", fill: "none", opacity: "1" });
  expect(await iconFill(page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "People" }))).toMatchObject({ kind: "closed", fill: "none" });

  // The + button shows only on the Home tab's section home pages (founder, 4 Dec 2026): Organizations has its own Add organization button. On the
  // Home dashboard the + opens the create sheet with the create pages this owner can see.
  await expect(page.locator("[data-phone-create]")).toHaveCount(0);
  await expect(page.locator("[data-list-add]:visible").first()).toHaveAccessibleName("Add organization");
  await page.goto(`${root}/home`);
  await page.getByRole("button", { name: "Create" }).click();
  const sheet = page.getByRole("dialog", { name: "Create" });
  await expect(sheet.getByRole("link", { name: "Campaign", exact: true })).toHaveAttribute("href", `${root}/campaigns/new`);
  await shots(page, "create-menu", [390]);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // Holding a tab (keyboard: Arrow Up) opens its sections; a plain tap opens the tab's first page.
  const home = tabs.getByRole("link", { name: "Home" });
  await home.focus();
  await page.keyboard.press("ArrowUp");
  const holdMenu = page.getByRole("menu", { name: "Home sections" });
  await expect(holdMenu.getByRole("menuitem", { name: "Office" })).toBeVisible();
  // FA-1: the open section carries a check (prototype hold menu); the others do not.
  await expect(holdMenu.locator("[data-hold-current]")).toHaveCount(1);
  await expect(holdMenu.getByRole("menuitem", { name: "Overview" })).toHaveAttribute("aria-current", "true");
  // The menu is only as wide as its items, not a fixed width.
  const menuWidth = await holdMenu.evaluate((el) => el.getBoundingClientRect().width);
  expect(menuWidth).toBeLessThan(200);
  await shots(page, "hold-menu", [390]);
  await page.keyboard.press("Escape");
  await expect(holdMenu).toBeHidden();
  await home.click();
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await shots(page, "home-tab");

  // Detail and create pages keep their own bottom bars: no dock there.
  await page.goto(`${root}/campaigns/new`);
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toHaveCount(0);
  // Pages without section pills: back on the left, the page's own title small in a pill in the middle, no big title in the page.
  await expect(page.locator("[data-phone-back]")).toBeVisible();
  const h1 = (await page.locator("main h1").first().textContent())?.trim() ?? "";
  await expect(page.locator("[data-phone-title]")).toHaveText(h1);
  expect(await page.locator("main h1").first().evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(1);
  expect((await page.locator("[data-phone-back]").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shots(page, "detail-header", [390]);
  // Desktop is unchanged: the dock and section pills are hidden from 1024px.
  await page.goto(`${root}/crm/people`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await expect(page.locator("[data-phone-sections]")).toBeHidden();
  await expect(page.locator("[data-phone-search]")).toBeHidden();
  await expect(page.locator("[data-phone-notifications]")).toBeHidden();
  expect(await page.locator("main h1").first().evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(20);
  await expect(page.locator("[data-shell-header]").getByRole("navigation", { name: /breadcrumb/i })).toBeVisible();
  expect(errors).toEqual([]);
});
