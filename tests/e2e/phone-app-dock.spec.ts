import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { addMember } from "./helpers/follow-up";

// The phone dock of the founder's navigation reference (19 Dec 2026): Home, Inbox, People, the last-used tool's button that opens the app grid inside the dock, and a
// separate round +. Synthetic data only. Screenshots go to UNIFIED_NAV_SHOTS (default test-results/unified-nav), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = `${process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav"}/r1`;
const headers = { origin };
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function checks(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode); await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
const dock = (page: Page) => page.locator("[data-app-dock]");

async function phoneToolsOpen(page: Page) {
  await dock(page).getByRole("button", { name: "Open applications" }).click(); await expect(page.locator("[data-app-grid]")).toBeVisible();
  // The page behind the grid is dimmed like the sheets: #000 at 60% with a 3px blur.
  const shade = await page.locator("[data-app-shade]").evaluate((node) => { const css = getComputedStyle(node); return { background: css.backgroundColor, filter: css.backdropFilter }; });
  expect(shade).toEqual({ background: "rgba(0, 0, 0, 0.6)", filter: "blur(3px)" });
}

test("ministry dock: Home, Inbox, People, the tools button and the +; the grid, Edit pins to Home, the last tool is remembered", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dock(page)).toBeVisible();
  await expect(dock(page).getByRole("link")).toHaveText(["", "", ""]);
  await expect(dock(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  for (const name of ["Home", "Inbox", "People"]) await expect(dock(page).getByRole("link", { name })).toBeVisible();
  const targets = await dock(page).locator("a, button").evaluateAll((nodes) => nodes.map((n) => { const b = n.getBoundingClientRect(); return [b.width, b.height]; }));
  for (const [w, h] of targets) { expect(w).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
  await checks(page, "dock");

  // The grid opens inside the dock, lists the tools this person can open, and a tool opens its real screen.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await expect(page.locator("[data-app-grid]")).toBeVisible();
  const names = await page.locator("[data-app-grid] li").allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual(expect.arrayContaining(["Tasks", "Calendar", "Docs", "Files", "Communities"]));
  expect(names.map((n) => n.trim())).not.toContain("People");
  for (const box of await page.locator("[data-app-grid] a").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
  // The open grid is modal: the page behind is inert, focus is inside the dock, Escape closes it and focus returns to the tools button.
  expect(await page.evaluate(() => document.querySelector("#main-content")?.closest("[inert]") !== null)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.closest("[data-app-dock]") !== null)).toBe(true);
  await checks(page, "grid-open");

  // Edit pins and unpins Home favorites (saved in the person's Home layout), and Done leaves Edit.
  await page.locator("[data-app-edit]").click();
  await expect(page.locator("[data-app-grid] button[aria-pressed]").first()).toBeVisible();
  const docs = page.locator("[data-app-grid]").getByRole("button", { name: /^Docs, / });
  await expect(docs).toHaveAttribute("aria-pressed", "false");
  const saved = page.waitForResponse((r) => r.url().includes("/home-layout/favorites") && r.request().method() === "PUT");
  await docs.click();
  expect((await saved).ok()).toBe(true);
  await expect(docs).toHaveAttribute("aria-pressed", "true");
  await checks(page, "grid-edit");
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const layout = await (await page.request.get(`/api/workspaces/${tenant}/home-layout`)).json();
  expect(layout.favorites).toContain("docs");

  // Opening a tool remembers it: the fourth button shows its icon, and Escape closes the grid.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.locator("[data-app-grid]").getByRole("link", { name: "Tasks" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks/);
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await expect(dock(page).getByRole("button", { name: "Open applications" })).toBeVisible();
  await page.goto(`${root}/home`);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hv:tool:")).length)).toBeGreaterThan(0);
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await expect(dock(page).getByRole("button", { name: "Open applications" })).toBeFocused();
  expect(await page.evaluate(() => document.querySelector("#main-content")?.closest("[inert]") === null)).toBe(true);

  // Tapping the shade closes the grid and does not reach the page underneath.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.mouse.click(195, 60);
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${root}/home`));

  await expect(page.getByRole("button", { name: "Create" })).toBeVisible();

  // A member can create (the + is there); the exact kinds per role are in tests/unit/phone-create-roles.test.ts.
  const member = await addMember(page, browser, "member", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await member.page.goto(`${root}/home`);
  await expect(member.page.getByRole("button", { name: "Create" })).toBeVisible();
  await member.context.close();

  // A viewer sees only what a viewer can open (no Finance, Newsletter or Forms), never a dead link, and no + (a viewer creates nothing).
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await viewer.page.goto(`${root}/home`);
  await expect(viewer.page.locator("[data-hydrated=true]")).toBeVisible();
  await phoneToolsOpen(viewer.page);
  const viewerApps = (await viewer.page.locator("[data-app-grid] li").allInnerTexts()).map((n) => n.trim());
  for (const name of ["Finance", "Newsletter", "Forms"]) expect(viewerApps).not.toContain(name);
  for (const href of await viewer.page.locator("[data-app-grid] a").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")))) expect(href).toMatch(new RegExp(`^${root}/`));
  await expect(viewer.page.getByRole("button", { name: "Create" })).toHaveCount(0);
  await viewer.context.close();
});

test("personal dock: Home, Discover, Connect, the grid of tools", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true); // finishes the first-run setup
  await page.goto("/account/welcome");
  await expect(dock(page)).toBeVisible();
  await expect(dock(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(dock(page).getByRole("link", { name: "Discover" })).toBeVisible();
  await expect(dock(page).getByRole("link", { name: "Connect" })).toHaveAttribute("href", "/account/connect"); // the person's chats
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  expect((await page.locator("[data-app-grid] li").allInnerTexts()).map((n) => n.trim())).toEqual(expect.arrayContaining(["Bible", "Library", "Notes", "Events", "Saved", "Prayer", "Churches", "Communities", "Calendar", "Settings"]));
  await expect(page.locator("[data-app-grid]").getByRole("link", { name: "Serving", exact: true })).toHaveCount(0);
  await expect(page.locator("[data-app-grid]").getByRole("link", { name: "Bible" })).toHaveAttribute("href", "/bible");
  await checks(page, "personal-grid");
  // Edit pins to the person's own profile: the choice survives a reload.
  await page.locator("[data-app-edit]").click();
  const notes = page.locator("[data-app-grid]").getByRole("button", { name: /^Notes, / });
  const was = await notes.getAttribute("aria-pressed");
  const saved = page.waitForResponse((r) => r.url().includes("/api/account/home-prefs") && r.request().method() === "PUT");
  await notes.click();
  expect((await saved).ok()).toBe(true);
  const prefs = await (await page.request.get("/api/account/home-prefs")).json();
  expect(prefs.favorites.includes("notes")).toBe(was !== "true");
});

test("a pin that can't be saved goes back, with a notice", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.route(/\/(home-layout\/favorites|account\/home-prefs)$/, (route) => route.request().method() === "PUT" ? route.fulfill({ status: 500, json: {} }) : route.continue());
  for (const path of [`/workspaces/${tenant}/home`, "/account/welcome"]) {
    await page.goto(path);
    await dock(page).getByRole("button", { name: "Open applications" }).click();
    await page.locator("[data-app-edit]").click();
    const pin = page.locator("[data-app-grid] button[aria-pressed=false]").first(), label = (await pin.getAttribute("aria-label"))!.split(",")[0]!;
    const same = page.locator("[data-app-grid]").getByRole("button", { name: new RegExp(`^${label}, `) });
    await same.click();
    await expect(page.getByText("Could not save. Try again.")).toBeVisible();
    await expect(same).toHaveAttribute("aria-pressed", "false");
  }
});

test("the Inbox dot is asked at opening, after the inbox and on return, not on every page", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  let asked = 0;
  await page.route("**/api/workspaces/*/home/unread", (route) => { asked++; return route.fulfill({ json: { unread: true } }); });
  await page.goto(`/workspaces/${tenant}/home`);
  const dot = dock(page).locator("[data-phone-tab='inbox'] [data-unread-dot]");
  await expect(dot).toBeVisible();
  expect(asked).toBe(1);
  // Moving between pages within the minute asks nothing; the dot stays.
  for (const [name, url] of [["People", /\/crm/], ["Home", /\/home$/], ["Inbox", /\/mail$/]] as const) {
    await dock(page).getByRole("link", { name }).click();
    await expect(page).toHaveURL(url);
    await expect(dot).toBeVisible();
  }
  expect(asked).toBe(1);
  await dock(page).getByRole("link", { name: "Home" }).click();
  await expect.poll(() => asked).toBe(2);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => asked).toBe(3);
});
