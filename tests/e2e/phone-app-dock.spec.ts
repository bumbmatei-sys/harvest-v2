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
  // The app-grid button is the big one (founder, 26 Dec 2026): at least 48px high and wider than a tab.
  const tools = (await dock(page).getByRole("button", { name: "Open applications" }).boundingBox())!;
  expect(tools.height).toBeGreaterThanOrEqual(48);
  expect(tools.width).toBeGreaterThan(targets[0]![0]! * 1.2);
  await checks(page, "dock");

  // The grid opens inside the dock, lists the tools this person can open, and a tool opens its real screen.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await expect(page.locator("[data-app-grid]")).toBeVisible();
  // The founder's twelve tiles in the founder's order (30 Dec 2026), each a flat square in its own colour with a white glyph.
  const names = await page.locator("[data-app-grid] [data-app-label]").allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual(["Workspace", "Finances", "Social", "Newsletter", "Forms", "Products", "Events", "Docs", "Files", "Public", "Reports", "Browser"]);
  const colours = await page.locator("[data-app-grid] [data-app-icon]").evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).backgroundColor));
  expect(colours).toEqual(["rgb(139, 113, 210)", "rgb(83, 165, 138)", "rgb(226, 117, 140)", "rgb(113, 124, 224)", "rgb(145, 179, 84)", "rgb(217, 155, 77)",
    "rgb(211, 75, 66)", "rgb(216, 171, 76)", "rgb(101, 133, 223)", "rgb(85, 159, 173)", "rgb(155, 119, 209)", "rgb(87, 153, 212)"]);
  for (const box of await page.locator("[data-app-grid] a").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
  // The open grid is modal: the page behind is inert, focus is inside the dock, Escape closes it and focus returns to the tools button.
  expect(await page.evaluate(() => document.querySelector("#main-content")?.closest("[inert]") !== null)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.closest("[data-app-dock]") !== null)).toBe(true);
  await checks(page, "grid-open");
  // On the narrowest phone the larger grid fits without scrolling and nothing goes sideways.
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.locator("[data-app-grid]").evaluate((grid) => grid.scrollHeight - grid.clientHeight)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await page.locator("[data-app-grid] a > span").first().boundingBox())!.width).toBeGreaterThanOrEqual(52);
  await page.setViewportSize({ width: 390, height: 844 });

  // Edit: Home favorites are their own list of single tools, saved in the person's Home layout.
  await page.locator("[data-app-edit]").click();
  await page.locator("[data-app-favorites]").click();
  const sheet = page.locator("[data-app-favorites-sheet]");
  const docs = sheet.getByRole("checkbox", { name: "Docs" });
  await expect(docs).toHaveAttribute("aria-checked", "false");
  // A pinned tool of a tile shows as pinned under its own name (Calendar is a church's default favorite).
  await expect(sheet.getByRole("checkbox", { name: "Calendar" })).toHaveAttribute("aria-checked", "true");
  const saved = page.waitForResponse((r) => r.url().includes("/home-layout/favorites") && r.request().method() === "PUT");
  await docs.click();
  expect((await saved).ok()).toBe(true);
  await expect(docs).toHaveAttribute("aria-checked", "true");
  await checks(page, "favorites");
  await sheet.getByRole("button", { name: "Back", exact: true }).click();
  await expect(sheet).toHaveCount(0);

  // The order of the tiles is the person's own: moved with the buttons and with the keyboard, and still there after a reload.
  const names2 = async () => (await page.locator("[data-app-grid] [data-app-label]").allInnerTexts()).map((n) => n.trim());
  const put = () => page.waitForResponse((r) => r.url().includes("/home-layout/favorites") && r.request().method() === "PUT");
  await page.locator('[data-app-arrange="finances"]').click();
  await expect(page.getByRole("button", { name: "Move Finances earlier" })).toBeEnabled();
  let write = put();
  await page.getByRole("button", { name: "Move Finances earlier" }).click();
  expect((await write).ok()).toBe(true);
  expect((await names2()).slice(0, 2)).toEqual(["Finances", "Workspace"]);
  await page.locator('[data-app-arrange="social"]').focus();
  write = put();
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  expect((await write).ok()).toBe(true);
  expect((await names2()).slice(0, 3)).toEqual(["Finances", "Social", "Workspace"]);
  await checks(page, "grid-edit");
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const layout = await (await page.request.get(`/api/workspaces/${tenant}/home-layout`)).json();
  expect(layout.favorites).toContain("docs");
  expect(layout.appOrder.slice(0, 3)).toEqual(["finances", "social", "workspace"]);
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  expect((await names2()).slice(0, 3)).toEqual(["Finances", "Social", "Workspace"]);

  // With text at twice the size, no name runs into another.
  const large = await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 780 });
    const boxes = await page.locator("[data-app-grid] [data-app-label]").evaluateAll((nodes) => nodes.map((n) => { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return { name: n.textContent, l: b.left, r: b.right, t: b.top, b: b.bottom }; }));
    const overlaps = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((o) => a.l < o.r - 0.5 && o.l < a.r - 0.5 && a.t < o.b - 0.5 && o.t < a.b - 0.5).map((o) => `${a.name}/${o.name}`));
    expect(overlaps, `names at ${width}`).toEqual([]);
    // Never a single column: two tiles at least share a row.
    expect(new Set(boxes.map((box) => Math.round(box.t))).size, `rows at ${width}`).toBeLessThan(boxes.length / 1.5);
    await page.screenshot({ path: `${dir}/grid-large-${width}.png` });
  }
  await large.evaluate((node) => (node as HTMLElement).remove());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");

  // Opening a tool remembers it: the fourth button shows its icon, and Escape closes the grid.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.locator("[data-app-grid]").getByRole("link", { name: "Workspace" }).click();
  await expect(page).toHaveURL(/\/campaigns$/);
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  // The tile's other tools are one tap away, under the header's title.
  await page.locator("button[data-phone-identity]").click();
  const picker = page.locator("[data-phone-page-sheet]");
  await expect(picker.getByRole("link")).toHaveText(["Projects", "Tasks", "Calendar"]);
  await expect(picker.getByRole("heading", { name: "Workspace" })).toBeVisible();
  await checks(page, "workspace-picker");
  await picker.getByRole("link", { name: "Tasks" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks/);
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
  const viewerApps = (await viewer.page.locator("[data-app-grid] [data-app-label]").allInnerTexts()).map((n) => n.trim());
  for (const name of ["Finances", "Newsletter", "Forms"]) expect(viewerApps).not.toContain(name);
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
  expect((await page.locator("[data-app-grid] li").allInnerTexts()).map((n) => n.trim())).toEqual(expect.arrayContaining(["Bible", "Library", "Notes", "Events", "Saved", "Directory", "Communities", "Calendar"]));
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
