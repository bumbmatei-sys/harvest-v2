import { unifiedNavOn } from "./helpers/unified-nav";
import { mkdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The account menu opened by the phone header avatar (founder mockup docs/design/settings/account-menu-reference.html, 18 Dec 2026): identity, Switch ministry
// (the ministry with a logo tile, role and member count, a check on the current one, then Personal app), the plan row and a disabled Upgrade (owners, in a
// ministry), Settings and Sign out. At 390 in light and dark, with the mockup rendered next to it (Day mode = body.light) and the key measurements compared.
// Screenshots (the app, the mockup and the two side by side) go to ACCOUNT_MENU_SHOTS; never committed. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const dir = process.env.ACCOUNT_MENU_SHOTS ?? "test-results/account-menu-shots";
const headers = { origin };
const reference = join(process.cwd(), "docs/design/settings/account-menu-reference.html");

type Box = { x: number; y: number; width: number; height: number };
async function box(locator: Locator): Promise<Box> {
  const found = await locator.first().boundingBox();
  if (!found) throw new Error("no box");
  return { x: Math.round(found.x), y: Math.round(found.y), width: Math.round(found.width), height: Math.round(found.height) };
}
const style = (locator: Locator, property: string) => locator.first().evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

async function mockup(page: Page, mode: "light" | "dark") {
  await page.goto(pathToFileURL(reference).href);
  if (mode === "light") await page.evaluate(() => document.body.classList.add("light"));
  await expect(page.locator(".menu")).toBeVisible();
  await page.waitForTimeout(400); // the mockup menu fades and scales in over 150ms: measure and shoot it settled
}

test("account menu on a phone: the founder's mockup next to the app, light and dark", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "paulgrant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  const trigger = page.locator("[data-phone-account]").getByRole("button", { name: "Account menu", exact: true });
  await trigger.click();
  const menu = page.locator("[data-account-menu]");
  await expect(menu).toBeVisible();

  // ---- Contents, top to bottom ---------------------------------------------------------------------------------------------------------------------
  await expect(menu.locator("[data-account-identity]")).toContainText("paulgrant");
  await expect(menu.locator("[data-account-identity]")).toContainText("Harvest account");
  await expect(menu.getByText("Switch ministry", { exact: true }).first()).toBeVisible();
  const current = menu.getByRole("menuitem", { name: /Grace Church/ });
  await expect(current).toHaveAttribute("aria-current", "true");
  await expect(current).toContainText("Owner · 1 member");
  await expect(menu.getByRole("menuitem", { name: "Personal app" })).toHaveAttribute("href", "/account/welcome");
  await expect(menu.locator("[data-plan-usage]")).toContainText("Free plan");
  await expect(menu.locator("[data-plan-usage]")).toContainText(/\d+ of 100 contacts/);
  const upgrade = menu.locator("[data-plan-upgrade]");
  await expect(upgrade).toHaveAttribute("aria-disabled", "true");
  await expect(upgrade).toContainText("Coming soon");
  await expect(menu.getByRole("menuitem", { name: "Settings", exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Sign out", exact: true })).toBeVisible();
  expect(await menu.innerText()).not.toMatch(/workspace/i);
  // On the unified phone this menu is the shared bottom sheet (founder, 19 Dec 2026): the name and "Harvest account" are its header, the backdrop is the sheet's own.
  if (unifiedNavOn) await expect(menu.locator("[data-sheet-title]")).toContainText("paulgrant");
  else await expect(page.locator("[data-account-shade]")).toBeVisible();

  if (unifiedNavOn) {
    const sheet = await box(menu), viewport = page.viewportSize()!;
    expect(sheet.x).toBeLessThanOrEqual(1);
    expect(sheet.width).toBeGreaterThanOrEqual(viewport.width - 1);
    expect(Math.abs(sheet.y + sheet.height - viewport.height)).toBeLessThanOrEqual(1);
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} axe`).toEqual([]);
      await page.screenshot({ path: `${dir}/app-${mode}.png` });
    }
  } else {
  // ---- Geometry against the mockup (390 wide) --------------------------------------------------------------------------------------------------------
  const app = await box(menu), appRadius = await style(menu, "border-top-left-radius"), appBorder = await style(menu, "border-top-width");
  expect(app.x).toBe(12);
  expect(app.width).toBe(302);
  expect(appRadius).toBe("18px");
  expect(appBorder).toBe("1px");
  for (const item of await menu.getByRole("menuitem").all()) expect((await box(item)).height, "row height").toBeGreaterThanOrEqual(44);
  expect((await box(menu.locator("span.grid").first())).width).toBe(37); // the logo tile
  const track = menu.locator("[data-plan-usage] span[aria-hidden]");
  expect((await box(track)).height).toBe(5);
  expect(await smallTouchTargets(page, { scope: "[data-account-menu]", heightOnly: true })).toEqual([]);

  const metrics: Record<string, Box> = { menu: app, identity: await box(menu.locator("[data-account-identity]")), tile: await box(menu.locator("span.grid").first()), track: await box(track), settings: await box(menu.getByRole("menuitem", { name: "Settings", exact: true })) };

  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await expect(menu).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} axe`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${mode} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/app-${mode}.png` });

    // The mockup in a second tab at the same size, then both images side by side.
    const other = await (await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" })).newPage();
    await mockup(other, mode);
    await other.screenshot({ path: `${dir}/mockup-${mode}.png` });
    const mock = { menu: await box(other.locator(".menu")), identity: await box(other.locator(".identity")), tile: await box(other.locator(".menu .logo").first()), track: await box(other.locator(".track")), settings: await box(other.getByRole("button", { name: "Settings", exact: true })) };
    if (mode === "light") for (const key of Object.keys(mock) as (keyof typeof mock)[]) console.log(`MEASURE ${key} mockup=${JSON.stringify(mock[key])} app=${JSON.stringify(metrics[key])}`);
    const pair = await browser.newContext({ viewport: { width: 800, height: 880 } }), side = await pair.newPage();
    const encode = async (name: string) => `data:image/png;base64,${(await readFile(`${dir}/${name}-${mode}.png`)).toString("base64")}`;
    await side.setContent(`<body style="margin:0;display:flex;gap:20px;background:#888;padding:16px;font:12px system-ui"><div><p>Founder mockup (${mode === "light" ? "Day" : "Night"})</p><img width=390 src="${await encode("mockup")}"></div><div><p>Harvest</p><img width=390 src="${await encode("app")}"></div></body>`);
    await side.screenshot({ path: `${dir}/side-by-side-${mode}.png` });
    await other.context().close(); await pair.close();
  }

  }

  // ---- Escape closes it and focus returns to the avatar ---------------------------------------------------------------------------------------------------
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page.locator("[data-account-shade]")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  // A tap outside closes it too (the shade is outside the menu).
  await trigger.click();
  await expect(menu).toBeVisible();
  await page.mouse.click(200, unifiedNavOn ? 30 : 700);
  await expect(menu).toHaveCount(0);

  // ---- Settings and Plan and usage open from the menu ---------------------------------------------------------------------------------------------------
  await trigger.click();
  await menu.locator("[data-plan-usage]").click();
  await expect(page).toHaveURL(/[?&]settings=plan/);
  await page.keyboard.press("Escape");
  await trigger.click();
  await menu.getByRole("menuitem", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/[?&]settings=home/);
  expect(errors).toEqual([]);
});
