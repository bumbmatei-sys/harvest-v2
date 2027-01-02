import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { closePageMenu, phonePageEntry, unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M22 (founder approval of 11 Dec 2026, area 10, reuse only): the Store Dashboard on phones, first pill of Selling, with the Start selling
// card, the three start steps (Payments greyed) and the Tools grid, at 390 and 360, light and dark (axe, 44px targets, no sideways scroll); desktop at 1440
// keeps its sidebar without the phone-only page. Synthetic data only (@example.invalid). Screenshots go to M22_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.M22_SHOTS ?? "test-results/m22-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone = true) {
  expect.soft(await page.locator("nextjs-portal").evaluateAll((portals) => portals.map((portal) => portal.shadowRoot?.textContent ?? "").filter((text) => /Issue/.test(text))), `${name} dev issues`).toEqual([]);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function phoneOf(browser: Browser, owner: Page, width = 390) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}

test("M22 on phones: Store Dashboard with Start selling, start steps and Tools; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await signIn(page, `m22-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, stamp = Date.now().toString(36);

  const phone = await phoneOf(browser, page);
  // The Store tab opens on Selling's Dashboard for an owner: the first page pill.
  await phone.goto(`${root}/home`);
  if (unifiedNavOn) {
    // The Manage destination's Products section opens on that Dashboard (its first page, then the tab row's first tab).
    await phone.goto(`${root}/files`);
  } else await expect(phone.locator("[data-phone-tab=store]")).toHaveAttribute("href", `${root}/store`);
  await phone.goto(`${root}/store`);
  // The Store tool opens on the product list (founder, 22 Dec 2026); the Dashboard stays one tap away in the same picker.
  await expect(await phonePageEntry(phone)).toHaveText(unifiedNavOn ? "Products" : "Dashboard");
  await expect(await phonePageEntry(phone, "Dashboard")).toHaveAttribute("aria-current", "page");
  await closePageMenu(phone);

  // Nothing set up yet: the Start selling card (no row of page links: the kinds are the Tools below), every step to do (Payments greyed, not a link), and the Tools.
  for (const width of [390, 360]) {
    await phone.setViewportSize({ width, height: 844 });
    await phone.goto(`${root}/store`);
    const start = phone.locator("[data-store-dashboard]");
    await expect(start.getByRole("heading", { name: "Start selling" })).toBeVisible();
    await expect(start.getByRole("navigation", { name: "What you can offer" })).toHaveCount(0); // founder rule 18 Dec: no in-screen row of links to other pages
    await expect(start).not.toContainText(/Coaching|Membership|Workshop/);
    await expect(phone.locator("[data-store-step]")).toHaveCount(3);
    await expect(phone.locator("[data-store-step=page]")).toHaveAttribute("data-state", "next");
    await expect(phone.locator("[data-store-step=page] a")).toHaveAttribute("href", `${root}/link-in-bio`);
    await expect(phone.locator("[data-store-step=payments]")).toHaveAttribute("data-state", "waiting");
    await expect(phone.locator("[data-store-step=payments] a")).toHaveCount(0);
    await expect(phone.locator("[data-store-step=payments] [aria-disabled=true]")).toContainText("After paid selling launches");
    await expect(phone.locator("[data-store-step=product] a")).toHaveAttribute("href", `${root}/products`);
    await expect(phone.locator("[data-store-tool]")).toHaveText(["Products", "Courses", "Communities", "Newsletter", "Link in bio"]);
    await audit(phone, `start-${width}`);
  }
  // Three tiles to a row, square.
  const tiles = await phone.locator("[data-store-tool]").evaluateAll((links) => links.map((link) => { const box = link.getBoundingClientRect(); return { top: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) }; }));
  expect(tiles[0].top).toBe(tiles[2].top);
  expect(tiles[3].top).toBeGreaterThan(tiles[0].top);
  expect(Math.abs(tiles[0].w - tiles[0].h)).toBeLessThanOrEqual(1);
  // With nothing to sell yet, the product list's empty state is the same start steps.
  if (unifiedNavOn) {
    await phone.goto(`${root}/products`);
    await expect(phone.locator("main [data-store-step]").filter({ visible: true })).toHaveCount(3);
    await expect(phone.locator("main [data-store-step=product] a")).toHaveAttribute("href", `${root}/products/new`);
    await audit(phone, "products-empty-390");
    await phone.goto(`${root}/store`);
  }

  // A step opens its screen.
  await phone.locator("[data-store-step=product] a").click();
  await expect(phone).toHaveURL(new RegExp(`${root}/products$`));

  // The ministry page published with a name, and one published download: both steps done (struck through), the card gone, View store page in a new tab.
  const published = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers: { origin }, data: { version: 0, published: true, fields: { name: { value: "Grace Community Church", visibility: "public" } } } });
  expect(published.ok(), await published.text()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query("insert into catalog_items (tenant_id,id,slug,title,kind,state,visibility) values ($1,$2,$3,'Prayer guide','download','published','listed')", [tenant, randomUUID(), `prayer-guide-${stamp}`]);
  } finally { await admin.end(); }
  for (const width of [390, 360]) {
    await phone.setViewportSize({ width, height: 844 });
    await phone.goto(`${root}/store`);
    await expect(phone.getByRole("heading", { name: "Start selling" })).toHaveCount(0);
    await expect(phone.locator("[data-store-step=page]")).toHaveAttribute("data-state", "done");
    await expect(phone.locator("[data-store-step=page]")).toContainText(`/creators/${tenant}`);
    await expect(phone.locator("[data-store-step=product]")).toHaveAttribute("data-state", "done");
    await expect(phone.locator("[data-store-step=product]")).toContainText("1 published");
    await expect(phone.locator("[data-store-step=product] .line-through")).toHaveText("Publish your first product");
    await expect(phone.locator("[data-store-step=payments]")).toHaveAttribute("data-state", "waiting");
    const view = phone.locator("[data-store-tool=viewStore]");
    await expect(view).toHaveAttribute("href", `/creators/${tenant}`);
    await expect(view).toHaveAttribute("target", "_blank");
    await audit(phone, `done-${width}`);
  }

  // Desktop 1440: no sidebar entry for the phone-only Dashboard; Products keeps its own page.
  await page.goto(`${root}/products`);
  await expect(page.getByRole("heading", { level: 1, name: "Products" })).toBeVisible();
  await expect(page.locator("[data-phone-tabs]")).toBeHidden();
  // The header's menu is the one way back to the Store on a computer: no other visible link, and the phone menu's (hidden at this width) is not another.
  await expect(page.locator(`a[href="${root}/store"]`).filter({ visible: true })).toHaveCount(0);
  await page.locator("[data-store-menu]").getByRole("button", { name: "Products" }).click();
  await expect(page.locator(`[role=menu] a[href="${root}/store"]`)).toBeVisible();
  await page.keyboard.press("Escape");
  await audit(page, "products-1440", false);
});
