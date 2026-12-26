import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { addMember } from "./helpers/follow-up";
import { settleForAxe } from "./helpers/settle";

// Calmer desktop sidebar (founder decisions, 4 Dec 2026): icons only on section headers, each section's pages on a thin line with a dot each,
// a Create button at the top that opens the phone's create menu, then Home, Discover and Communities above the work sections. Desktop only.
// Synthetic data and the local test database only. Screenshots go to SIDEBAR_SHOTS (default audit-shots), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const off = process.env.HARVEST_SHELL_MODES === "disabled";
// The unified menu replaced the per-mode sidebar this spec describes; the earlier menu is still exercised by a HARVEST_UNIFIED_NAV=disabled parity run.
const unifiedOn = process.env.HARVEST_UNIFIED_NAV !== "disabled";
const dir = process.env.SIDEBAR_SHOTS ?? "audit-shots";

const nav = (page: Page) => page.getByRole("navigation", { name: /^Ministry navigation/ });
const axe = async (page: Page) => {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
};
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}

/** Create on a computer is the centred window (24 Dec 2026): in the middle of the screen and wholly on it. */
async function centred(page: Page, dialog: Locator) {
  await expect(async () => {
    const box = (await dialog.boundingBox())!, view = page.viewportSize()!;
    expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThanOrEqual(1);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  }).toPass();
}

test("desktop sidebar: section icons, dot sub-lists, Create menu, top rows, icon rail and role filtering", async ({ page, browser }) => {
  test.skip(off || unifiedOn, "the per-mode sidebar is off, or the unified menu replaced it (the unified spec covers the same ground)");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const menu = nav(page);

  // Create first, then Home, Discover and Communities, then the mode's own rows.
  const create = menu.getByRole("button", { name: "Create", exact: true });
  await expect(create).toBeVisible();
  const top = menu.locator("[data-sidebar-top] a");
  await expect(top).toHaveText(["Home", "Discover", "Communities"]);
  await expect(top.first()).toHaveAttribute("href", `${root}/home`);
  const order = await menu.locator("[data-sidebar-create], [data-sidebar-top] a, [data-mode-entries] a, [data-nav-section] > button").evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));
  expect(order.slice(0, 6)).toEqual(["Create", "Home", "Discover", "Communities", "Ministries", "Office"]);

  // Section headers carry the only icons; the pages under them have none, only a dot on the line, the open page's dot filled.
  const sections = menu.locator("[data-nav-section]");
  expect(await sections.count()).toBeGreaterThanOrEqual(4);
  for (const section of await sections.all()) await expect(section.locator(":scope > button > svg.lucide:not(.lucide-chevron-right)")).toHaveCount(1);
  const pages = menu.locator('[data-sidebar="menu-sub-button"]');
  expect(await pages.count()).toBeGreaterThanOrEqual(6);
  await expect(pages.locator("svg")).toHaveCount(0);
  await expect(menu.locator('[data-sidebar="menu-sub"]').first()).toHaveCSS("border-left-width", "1px");
  const people = menu.getByRole("link", { name: "People", exact: true });
  await expect(people).toHaveAttribute("aria-current", "page");
  await expect(people).toHaveAttribute("data-active", "true");
  await expect(menu.locator('[data-nav-dot="active"]')).toHaveCount(1);
  expect(await menu.locator("[data-nav-dot]").count()).toBe(await pages.count());
  // A section folds and unfolds.
  const peopleSection = menu.getByRole("button", { name: "People", exact: true });
  await peopleSection.click();
  await expect(people).toHaveCount(0);
  await peopleSection.click();
  await expect(people).toBeVisible();
  await page.mouse.move(900, 500);

  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await axe(page);
    await page.screenshot({ path: `${dir}/sidebar-1440-${mode}.png` });
  }
  await scheme(page, "light");

  // Create opens the phone's create menu beside the sidebar: the same groups and kinds, with the open tab's group first.
  await create.click();
  const sheet = page.getByRole("dialog", { name: "Create" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("[data-create-group]").first()).toHaveAttribute("data-create-group", "people");
  await expect(sheet.getByRole("link", { name: "Project", exact: true })).toHaveAttribute("href", `${root}/campaigns/new`);
  await expect(sheet.getByRole("searchbox", { name: "Search what to create" })).toBeVisible();
  await centred(page, sheet);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await axe(page);
    await page.screenshot({ path: `${dir}/sidebar-create-1440-${mode}.png` });
  }
  await scheme(page, "light");
  await sheet.getByRole("link", { name: "Form", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/forms/new$`));
  await expect(page.getByRole("dialog", { name: "Create" })).toHaveCount(0);

  // The top rows lead every mode: on a Public page they stay, the Operations sections give way to Public's.
  await nav(page).getByRole("link", { name: "Communities", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/communities$`));
  await expect(nav(page).locator("[data-sidebar-top] a")).toHaveText(["Home", "Discover", "Communities"]);
  await expect(nav(page).getByRole("link", { name: "Communities", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav(page).getByRole("button", { name: "Office", exact: true })).toHaveCount(0);

  // Collapsed icon rail: Create, the top rows and one icon per section, each with its name under it; a section opens its pages in a flyout.
  await page.goto(`${root}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toHaveCount(1);
  const rail = nav(page);
  await expect(rail.locator('[data-sidebar="menu-sub"]')).toHaveCount(0);
  for (const name of ["Create", "People", "Office"]) {
    // A 40px round button with its name under it, and no tooltip that would say the name twice (founder, 22 Dec 2026).
    const entry = rail.getByRole("button", { name, exact: true });
    await expect(entry).toContainText(name);
    expect((await entry.locator("span").first().boundingBox())!.width, name).toBe(40);
  }
  await rail.getByRole("button", { name: "Office", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await rail.getByRole("button", { name: "People", exact: true }).click();
  const flyout = page.getByRole("menu");
  await expect(flyout.getByRole("menuitem", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(flyout.getByRole("menuitem", { name: "Imports", exact: true })).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/sidebar-rail-flyout-1440-${mode}.png` });
  }
  await page.keyboard.press("Escape");
  await expect(flyout).toHaveCount(0);
  await page.mouse.move(900, 500);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await axe(page);
    await page.screenshot({ path: `${dir}/sidebar-rail-1440-${mode}.png` });
  }
  await scheme(page, "light");
  await rail.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Create" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"][data-state="expanded"]')).toHaveCount(1);

  // Role filtering as on the phone: a member's menu leaves out what only owners and admins create; a viewer, who creates nothing, has no Create.
  const member = await addMember(page, browser, "member", `/api/workspaces/${tenant}`);
  await member.page.goto(`${root}/crm/people`);
  await expect(member.page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(nav(member.page).locator("[data-sidebar-top] a")).toHaveText(["Home", "Discover", "Communities"]);
  await nav(member.page).getByRole("button", { name: "Create", exact: true }).click();
  const memberSheet = member.page.getByRole("dialog", { name: "Create" });
  await expect(memberSheet.getByRole("link", { name: "Person" })).toBeVisible();
  await expect(memberSheet.getByRole("link", { name: "Form", exact: true })).toHaveCount(0);
  await member.context.close();
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`);
  await viewer.page.goto(`${root}/home`);
  await expect(viewer.page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(nav(viewer.page).getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav(viewer.page).getByRole("button", { name: "Create", exact: true })).toHaveCount(0);
  await viewer.context.close();

  // Phones keep the phone menu: no sidebar Create button below 1024px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/home`);
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(page.locator("[data-sidebar-create]")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("unified desktop sidebar: Create, Discover, five destinations with section icons and dot sub-lists, Create menu, icon rail, role filtering", async ({ page, browser }) => {
  test.skip(!unifiedOn, "the earlier per-mode sidebar is on");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const menu = nav(page);

  // Create first, then the destinations (Home, Communities and the work sections are inside them), with the Discover shortcut below them as in the founder's mockup.
  const create = menu.getByRole("button", { name: "Create", exact: true });
  await expect(create).toBeVisible();
  const top = menu.locator("[data-sidebar-top] a");
  await expect(top).toHaveText(["Discover"]);
  await expect(top.first()).toHaveAttribute("href", `${root}/discover`);
  const order = await menu.locator("[data-sidebar-create], [data-sidebar-top] a, [data-mode-entries] > :is(div, ul) a[data-nav-destination-link], [data-mode-entries] a[href='/']").evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));
  expect(order).toEqual(["Create", "Home", "Connect", "Inbox", "Publish", "Manage", "Discover"]);

  // Destination headers carry the only icons; the sections under the open one have none, only a dot on the line, the open section's dot filled.
  const destinations = menu.locator("[data-nav-destination]");
  await expect(destinations).toHaveCount(5);
  for (const destination of await destinations.all()) await expect(destination.locator(":scope > a > svg")).toHaveCount(1);
  const pages = menu.locator('[data-sidebar="menu-sub-button"]');
  // People, Projects, Services, Communities, Connections.
  expect(await pages.count()).toBe(5);
  await expect(pages.locator("svg")).toHaveCount(0);
  await expect(menu.locator('[data-sidebar="menu-sub"]').first()).toHaveCSS("border-left-width", "1px");
  const people = menu.getByRole("link", { name: "People", exact: true });
  await expect(people).toHaveAttribute("aria-current", "page");
  await expect(people).toHaveAttribute("data-active", "true");
  await expect(menu.locator('[data-nav-dot="active"]')).toHaveCount(1);
  expect(await menu.locator("[data-nav-dot]").count()).toBe(await pages.count());
  // A destination folds and unfolds with its chevron.
  await menu.getByRole("button", { name: "Hide Connect sections" }).click();
  await expect(people).toHaveCount(0);
  await menu.getByRole("button", { name: "Show Connect sections" }).click();
  await expect(people).toBeVisible();
  await page.mouse.move(900, 500);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await axe(page);
    await page.screenshot({ path: `${dir}/sidebar-unified-1440-${mode}.png` });
  }
  await scheme(page, "light");

  // Create opens the phone's create menu beside the sidebar: the same groups and kinds, with the open destination's group first.
  await create.click();
  const sheet = page.getByRole("dialog", { name: "Create" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("[data-create-group]").first()).toHaveAttribute("data-create-group", "people");
  await expect(sheet.getByRole("link", { name: "Project", exact: true })).toHaveAttribute("href", `${root}/campaigns/new`);
  await expect(sheet.getByRole("searchbox", { name: "Search what to create" })).toBeVisible();
  await centred(page, sheet);
  await sheet.getByRole("link", { name: "Form", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/forms/new$`));
  await expect(page.getByRole("dialog", { name: "Create" })).toHaveCount(0);

  // Communities is Connect's section now; Discover stays pinned.
  await nav(page).getByRole("link", { name: "Communities", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/communities$`));
  await expect(nav(page).locator("[data-sidebar-top] a")).toHaveText(["Discover"]);
  await expect(nav(page).getByRole("link", { name: "Communities", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav(page).getByRole("link", { name: "Imports", exact: true })).toHaveCount(0);

  // Collapsed icon rail: Create and one icon per destination, each with its name under it; a destination opens its sections in a flyout.
  await page.goto(`${root}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toHaveCount(1);
  const rail = nav(page);
  await expect(rail.locator('[data-sidebar="menu-sub"]')).toHaveCount(0);
  for (const name of ["Create", "Connect", "Manage"]) {
    // A 40px round button with its name under it, and no tooltip that would say the name twice (founder, 22 Dec 2026).
    const entry = rail.getByRole("button", { name, exact: true });
    await expect(entry).toContainText(name);
    expect((await entry.locator("span").first().boundingBox())!.width, name).toBe(40);
  }
  await rail.getByRole("button", { name: "Manage", exact: true }).hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await rail.getByRole("button", { name: "Connect", exact: true }).click();
  const flyout = page.getByRole("menu");
  await expect(flyout.getByRole("menuitem", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(flyout.getByRole("menuitem", { name: "Connections", exact: true })).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/sidebar-unified-rail-flyout-1440-${mode}.png` });
  }
  await page.keyboard.press("Escape");
  await expect(flyout).toHaveCount(0);
  await page.mouse.move(900, 500);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await axe(page);
  }
  await scheme(page, "light");
  await rail.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Create" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"][data-state="expanded"]')).toHaveCount(1);

  // Role filtering as on the phone: a member's menu leaves out what only owners and admins create; a viewer, who creates nothing, has no Create.
  const member = await addMember(page, browser, "member", `/api/workspaces/${tenant}`);
  await member.page.goto(`${root}/crm/people`);
  await expect(member.page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(nav(member.page).locator("[data-sidebar-top] a")).toHaveText(["Discover"]);
  await nav(member.page).getByRole("button", { name: "Create", exact: true }).click();
  const memberSheet = member.page.getByRole("dialog", { name: "Create" });
  await expect(memberSheet.getByRole("link", { name: "Person" })).toBeVisible();
  await expect(memberSheet.getByRole("link", { name: "Form", exact: true })).toHaveCount(0);
  await member.context.close();
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`);
  await viewer.page.goto(`${root}/home`);
  await expect(viewer.page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(nav(viewer.page).getByRole("link", { name: "Today", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav(viewer.page).getByRole("button", { name: "Create", exact: true })).toHaveCount(0);
  await viewer.context.close();

  // Phones keep the phone menu: no sidebar Create button below 1024px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/home`);
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(page.locator("[data-sidebar-create]")).toHaveCount(0);
  expect(errors).toEqual([]);
});
