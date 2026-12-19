import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { pageMenuTrigger, unifiedNavOn } from "./helpers/unified-nav";

// FA-1 + FA-3 (founder approval, 11-12 Dec 2026): the free app's phone navigation (32px text-only section pills, 34px icon and text page pills
// starting at the left, the small icon-only bottom bar, the hold menu with a check on the open section) and its + create sheet, which lists only
// what a free account can create today (a post in a joined community). The ministry app shares the shell and keeps working. Synthetic data only.
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.FA1_SHOTS ?? "audit-shots/fa1";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
/** axe, no sideways scroll and 44px targets at 390 and 360, light and dark, with a screenshot of each (the 390 ones are the PR's). */
async function audit(page: Page, name: string, { widths = [390, 360], targets = true }: { widths?: number[]; targets?: boolean } = {}) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    for (const value of ["light", "dark"] as const) {
      await scheme(page, value);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${value}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${value} scroll`).toBe(true);
      if (targets) for (const scope of ["[data-phone-dock]", "[data-free-phone-header]"]) expect(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${width} ${value} ${scope}`).toEqual([]);
      await page.screenshot({ path: `${shots}/${name}-${width}-${value}.png` });
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test("free app phone navigation and create sheet (FA-1, FA-3); ministry phone menu and desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  owner.on("pageerror", (error) => errors.push(error.message));
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const slug = `youth-${Date.now().toString(36)}`;
  const community = (await (await owner.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  let current = (await (await owner.request.get(api)).json()) as { version: number };
  current = await (await owner.request.patch(api, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);

  // Before joining anything there is nothing to create, so no + (kinds without a create path are never listed).
  await member.goto("/account/welcome");
  await expect(member.locator("[data-phone-tabs]")).toBeVisible();
  await expect(member.locator("[data-phone-create]")).toHaveCount(0);
  if (unifiedNavOn) {
    // The pages are the header's underline tabs (founder's layout reference, 18 Dec 2026): Home has Dashboard, Activity and Communities; the dock draws no page row.
    await expect(member.locator("[data-free-phone-header]").getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(["Dashboard", "Activity", "Communities"]);
    await expect(member.locator("[data-phone-dock]")).not.toHaveAttribute("data-dock-row");
  } else {
    // The earlier menu: Home Overview has two pages since FA-8 (Dashboard, Activity), so the pills draw the dock row and the content keeps its space.
    await expect(member.locator("[data-phone-dock]")).toHaveAttribute("data-dock-row", "");
    await expect(member.locator("[data-phone-dock]").getByRole("navigation", { name: "Pages" }).getByRole("link")).toHaveText(["Dashboard", "Activity"]);
    expect(await member.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--phone-dock-space").trim())).not.toBe("6rem");
  }

  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const join = member.getByRole("dialog", { name: "Join Youth Group" });
  await join.getByLabel("I confirm I am 18 or older").click();
  await join.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });

  // Home: the text-only section pills (32px inside the 44px bar), the small icon-only bottom bar, and the + on the main screen.
  await member.goto("/account/welcome");
  const header = member.locator("[data-free-phone-header]"), dock = member.locator("[data-phone-dock]");
  const sections = header.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(unifiedNavOn ? ["Dashboard", "Activity", "Communities"] : ["Overview", "Communities"]);
  await expect(sections.locator("svg")).toHaveCount(0);
  expect([(await box(member, "[data-phone-sections] ul")).height, (await box(member, "[data-phone-sections] a[aria-current=page]")).height]).toEqual(unifiedNavOn ? [45, 45] : [44, 32]); // the shared 45px underline tabs; the earlier menu keeps its 44px bar with 32px segments
  const tabs = dock.getByRole("navigation", { name: "Main menu" });
  expect((await box(member, "[data-phone-tabs]")).height).toBeLessThanOrEqual(unifiedNavOn ? 58 : 46); // the reference's 58px bottom bar
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  expect(await tabs.locator("a").evaluateAll((links) => links.every((link) => [...link.querySelectorAll("span")].every((span) => span.classList.contains("sr-only") || !span.textContent?.trim())))).toBe(true);
  if (unifiedNavOn) {
    // No floating + on Home (founder rule, 18 Dec 2026): only where there is a real create action and the list has items, i.e. Home > Communities. No dock page row.
    await expect(dock.locator("[data-phone-create]")).toHaveCount(0);
    await expect(dock).not.toHaveAttribute("data-dock-row");
  } else {
    // The earlier menu: the + shares the dock row with the Overview pills; the row is drawn and the content reserves its space.
    await expect(dock.locator("[data-phone-create]")).toBeVisible();
    await expect(dock).toHaveAttribute("data-dock-row", "");
    expect(await member.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--phone-dock-space").trim())).not.toBe("6rem");
    expect([(await dock.locator("[data-phone-create]").boundingBox())!.width, (await dock.locator("[data-phone-create]").boundingBox())!.height]).toEqual([44, 44]);
  }
  await audit(member, "free-home");

  // Hold menu (keyboard: Arrow Up): the Home tab's sections with their icons and a check on the open one; a one-section tab has no menu.
  const home = tabs.getByRole("link", { name: "Home" });
  await home.focus();
  await member.keyboard.press("ArrowUp");
  const hold = member.getByRole("menu", { name: "Home sections" });
  await expect(hold.getByRole("menuitem")).toHaveText(["Overview", "Communities"]);
  await expect(hold.getByRole("menuitem", { name: "Overview" })).toHaveAttribute("aria-current", "true");
  await expect(hold.locator("[data-hold-current]")).toHaveCount(1);
  await expect(hold.getByRole("menuitem", { name: "Communities" }).locator("svg")).toHaveCount(1);
  for (const item of await hold.getByRole("menuitem").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await audit(member, "free-hold-menu", { widths: [390], targets: false });
  await member.keyboard.press("Escape");
  await expect(hold).toBeHidden();
  await expect(tabs.getByRole("link", { name: "Library" })).not.toHaveAttribute("aria-haspopup");

  await member.goto(unifiedNavOn ? "/account/communities" : "/account/welcome");
  const plus = dock.locator("[data-phone-create]");
  await expect(plus).toBeVisible();
  expect([(await plus.boundingBox())!.width, (await plus.boundingBox())!.height]).toEqual(unifiedNavOn ? [54, 54] : [44, 44]);
  // The + sheet lists only what has a real create path: a post in each joined community that lets this person post.
  await plus.click();
  const sheet = member.getByRole("dialog", { name: "Create" });
  await expect(sheet.getByRole("heading", { name: "Community post" })).toBeVisible();
  await expect(sheet.locator("[data-create-group]")).toHaveCount(1);
  const post = sheet.getByRole("link", { name: "Youth Group" });
  await expect(post).toHaveAttribute("href", new RegExp(`^/communities/${slug}/forum\\?new=[0-9a-f-]{36}$`));
  for (const kind of ["Note", "Prayer request", "Bookmark"]) await expect(sheet.getByRole("link", { name: kind })).toHaveCount(0);
  await sheet.getByRole("searchbox").fill("zzz");
  await expect(sheet.getByRole("status")).toBeVisible();
  await sheet.getByRole("searchbox").fill("youth");
  await expect(post).toBeVisible();
  await sheet.getByRole("searchbox").fill("");
  await audit(member, "free-create-sheet", { widths: [390, 360], targets: false });
  await post.click();
  // The forum opens with its existing composer open.
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum\\?new=`));
  await expect(member.getByRole("dialog")).toBeVisible();

  // Library > Notes: with the unified menu the Library pages are the header's underline tabs and there is no floating +; the earlier menu has icon and text page pills
  // (34px, starting at the left edge) with the + at the right of the same row.
  await member.goto("/account/notes");
  const pages = unifiedNavOn ? header.getByRole("navigation", { name: "Sections" }) : dock.getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("link")).toHaveText([unifiedNavOn ? "My learning" : "Learning", "Notes", "Resources", "Downloads"]);
  await expect(pages.getByRole("link", { name: "Notes" })).toHaveAttribute("aria-current", "page");
  if (unifiedNavOn) await expect(member.locator("[data-phone-create]")).toHaveCount(0);
  else {
    expect((await box(member, "[data-phone-dock] [data-phone-pages] a[aria-current=page]")).height).toBe(34);
    expect(Math.abs((await box(member, "[data-phone-dock] [data-phone-pages]")).x - (await box(member, "[data-phone-tabs]")).x)).toBeLessThanOrEqual(1);
    const row = [await box(member, "[data-phone-dock] [data-phone-pages]"), await box(member, "[data-phone-create]")];
    expect(Math.abs(row[0].y + row[0].height / 2 - (row[1].y + row[1].height / 2))).toBeLessThan(2);
  }
  await audit(member, "free-library-notes");

  // No + on Library > Learning and Home > Communities (the prototype leaves them out), nor on a course.
  for (const path of unifiedNavOn ? ["/account/learning"] : ["/account/learning", "/account/communities"]) {
    await member.goto(path);
    await expect(member.locator("[data-phone-tabs]")).toBeVisible();
    await expect(member.locator("[data-phone-create]")).toHaveCount(0);
  }
  await audit(member, "free-library-learning", { widths: [390] });
  await member.goto("/account/learning");
  await expect((unifiedNavOn ? header : dock).getByRole("navigation", { name: unifiedNavOn ? "Sections" : "Pages" }).getByRole("link", { name: unifiedNavOn ? "My learning" : "Learning" })).toHaveAttribute("aria-current", "page");
  // Discover: the type pills (dock, starting at the left) or, with the unified menu, the header's underline tabs.
  await member.goto("/discover");
  await expect((unifiedNavOn ? header : dock).getByRole("navigation", { name: unifiedNavOn ? "Sections" : "Pages" }).getByRole("link")).toHaveText(["All", "Communities", "Courses", "Products"]);
  if (!unifiedNavOn) expect(Math.abs((await box(member, "[data-phone-dock] [data-phone-pages]")).x - (await box(member, "[data-phone-tabs]")).x)).toBeLessThanOrEqual(1);
  await audit(member, "free-discover", { widths: [390] });
  // Bible (Coming soon): one section, the + on its main screen.
  await member.goto("/coming-soon/bible");
  if (unifiedNavOn) await expect(member.locator("[data-phone-create]")).toHaveCount(0);
  else await expect(member.locator("[data-phone-create]")).toBeVisible();
  await audit(member, "free-bible", { widths: [390] });

  // Desktop 1440 keeps the free app's rail: no phone header, dock or +.
  await member.setViewportSize({ width: 1440, height: 900 });
  await member.goto("/account/welcome");
  await expect(member.locator("[data-phone-dock]")).toBeHidden();
  await expect(header).toBeHidden();
  await member.screenshot({ path: `${shots}/free-home-1440-light.png` });
  await context.close();

  // The ministry app shares the shell: its phone menu still works (pills at the left, the + on Home, the hold menu with its check).
  const ministry = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", storageState: await owner.context().storageState() });
  const staff = await ministry.newPage();
  staff.on("pageerror", (error) => errors.push(error.message));
  await staff.goto(`/workspaces/${tenant}/home`);
  await expect(staff.locator("[data-phone-create]")).toBeVisible();
  await staff.getByRole("button", { name: "Create" }).click();
  await expect(staff.getByRole("dialog", { name: "Create" }).getByRole("link", { name: "Campaign", exact: true })).toHaveAttribute("href", `/workspaces/${tenant}/campaigns/new`);
  await staff.keyboard.press("Escape");
  const staffTabs = staff.getByRole("navigation", { name: "Main menu" });
  await staffTabs.getByRole("link", { name: "Home" }).focus();
  await staff.keyboard.press("ArrowUp");
  const staffHold = staff.getByRole("menu", { name: "Home sections" });
  await expect(staffHold.locator("[data-hold-current]")).toHaveCount(1);
  await staff.keyboard.press("Escape");
  await staff.goto(`/workspaces/${tenant}/crm/people`);
  if (unifiedNavOn) {
    // The unified ministry menu has no dock page row: the top row shows Connect's sections and the section's other pages are the screen title's dropdown.
    await expect(staff.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
    await expect(pageMenuTrigger(staff)).toBeVisible();
    await expect(staff.locator("[data-phone-dock] [data-phone-pages]")).toHaveCount(0);
  } else expect(Math.abs((await box(staff, "[data-phone-dock] [data-phone-pages]")).x - (await box(staff, "[data-phone-tabs]")).x)).toBeLessThanOrEqual(1);
  await staff.goto(`/workspaces/${tenant}/home`);
  await audit(staff, "ministry-home", { widths: [390], targets: false });
  await ministry.close();
  expect(errors).toEqual([]);
});
