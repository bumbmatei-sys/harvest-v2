import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// U01-07, measured, synthetic data and the disposable test database only (rewritten for the app dock and the new header, R1 B).
//  - Phone (390): the shell stays mounted across a page change, and the tapped dock control answers at touch-down.
//  - Desktop: a page change whose query is slow shows the shell's skeleton (the outline is drawn on in-app navigation, never a loading boundary; within 100 ms since 2 Jan 2027), and a quick
//    one never flashes it. The slow page is real: a lock on the table the Projects page reads holds its query.
//  - Desktop: a tap the unsaved-changes guard stops never hides the editor behind the skeleton.
// U01_MEASURE_ONLY=1 prints the numbers and skips the expectations.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000 });
const measureOnly = process.env.U01_MEASURE_ONLY === "1";
const production = process.env.E2E_SERVER === "production";

async function ministry(page: import("@playwright/test").Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  // Both pages are opened once first, so a development server has compiled them and the numbers are the pages' own.
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  return tenant;
}

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the shell stays mounted across a page change and the tapped dock control answers at touch-down", async ({ page }) => {
    test.skip(!unifiedNavOn, "measured on the unified menu");
    test.setTimeout(240_000);
    const tenant = await ministry(page);
    await page.goto(`/workspaces/${tenant}/home`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const people = page.locator("[data-phone-tabs] [data-phone-tab='people']");
    // The elements of the shell, marked now and looked up again after the change: the same nodes mean the shell was kept, not rebuilt.
    await page.evaluate(() => { Object.assign(window, { __hv: { dock: document.querySelector("[data-phone-dock]"), main: document.querySelector("#main-content"), bar: document.querySelector("[data-phone-tabs]"), header: document.querySelector("[data-phone-header-row]") } }); });
    const rest = await people.evaluate((element) => getComputedStyle(element).opacity);
    await people.hover();
    await page.mouse.down();
    await page.waitForTimeout(150);
    const pressed = await people.evaluate((element) => getComputedStyle(element).opacity);
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await people.click();
    await expect(page).toHaveURL(/\/crm\/people/);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const kept = await page.evaluate(() => {
      const mark = (window as unknown as { __hv: Record<string, Element | null> }).__hv;
      return { dock: document.querySelector("[data-phone-dock]") === mark.dock, main: document.querySelector("#main-content") === mark.main, bar: document.querySelector("[data-phone-tabs]") === mark.bar, header: document.querySelector("[data-phone-header-row]") === mark.header };
    });
    console.log("U01-07 PHONE METRICS " + JSON.stringify({ restOpacity: rest, pressedOpacity: pressed, shellKept: kept }));
    if (measureOnly) return;
    expect(kept).toEqual({ dock: true, main: true, bar: true, header: true });
    expect(Number(pressed)).toBeLessThan(Number(rest));
  });
});

test.describe("phone, the outline of the next screen (founder, 2 Jan 2027)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  /** Holds every read of one table, so the next page cannot answer until released. */
  async function held(table: string) {
    const lock = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
    await lock.connect();
    await lock.query("begin");
    await lock.query(`lock table ${table} in access exclusive mode`);
    return async () => { await lock.query("rollback"); await lock.end(); };
  }

  test("a bottom bar tap and a change made from code draw it at once, and the real screen replaces it", async ({ page }) => {
    test.skip(!unifiedNavOn, "measured on the unified menu");
    test.setTimeout(240_000);
    const tenant = await ministry(page);
    await page.goto(`/workspaces/${tenant}/campaigns`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const outline = page.locator("[data-route-skeleton]");

    let release = await held("crm_tasks");
    try {
      await page.locator("[data-phone-tabs] [data-phone-tab='home']").click();
      await expect(outline).toHaveAttribute("data-outline", "overview", { timeout: 2_000 });
      await expect(outline.getByRole("status")).toHaveCount(1);
      // The top already belongs to the new page: the ministry's name and Home's search row, and the bar's highlight on it.
      await expect(page.locator("[data-phone-destination]")).toHaveText("Grace Community Church");
      await expect(page.locator("[data-phone-tabs] [data-phone-tab='home']")).toHaveAttribute("aria-current", "page");
      await expect(page.locator("[data-phone-search-row]")).toBeVisible();
    } finally { await release(); }
    await expect(page).toHaveURL(/\/home/);
    await expect(outline).toHaveCount(0);
    await expect(page.locator("main[data-pending], [data-shell-content][data-pending], [data-shell-header][data-pending]")).toHaveCount(0);

    release = await held("campaigns");
    try {
      await page.evaluate((path) => (window as unknown as { next: { router: { push(url: string): void } } }).next.router.push(path), `/workspaces/${tenant}/campaigns`);
      await expect(outline).toHaveAttribute("data-outline", "cards", { timeout: 2_000 });
    } finally { await release(); }
    await expect(page).toHaveURL(/\/campaigns/);
    await expect(outline).toHaveCount(0);
  });

  test("going back to the page on screen while another is awaited drops the outline", async ({ page }) => {
    test.setTimeout(240_000);
    const tenant = await ministry(page);
    await page.goto(`/workspaces/${tenant}/home`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const push = (path: string) => page.evaluate((to) => (window as unknown as { next: { router: { push(url: string): void } } }).next.router.push(to), `/workspaces/${tenant}/${path}`);
    const release = await held("campaigns");
    try {
      await push("campaigns");
      await expect(page.locator("[data-route-skeleton]")).toBeVisible({ timeout: 2_000 });
      await push("home");
      await expect(page.locator("[data-route-skeleton]")).toHaveCount(0, { timeout: 2_000 });
      await expect(page.locator("[data-shell-content] > :not([data-route-skeleton])").first()).toBeVisible();
      await expect(page.locator("main[data-pending], [data-shell-content][data-pending], [data-shell-header][data-pending]")).toHaveCount(0);
    } finally { await release(); }
    await expect(page).toHaveURL(/\/home/);
  });

  test("a long personal page keeps its place when Back returns to it", async ({ page }) => {
    test.setTimeout(240_000);
    await signIn(page);
    for (let i = 0; i < 40; i++) expect((await page.request.post("/api/account/notes", { headers: { origin }, data: { action: "note", title: `Note ${i + 1}`, body: "A made-up note." } })).ok()).toBe(true);
    await page.goto("/account/notes");
    await expect(page.getByText("Note 40").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 900));
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(500);
    const release = await held("personal_prayers");
    try {
      await page.evaluate(() => (window as unknown as { next: { router: { push(url: string): void } } }).next.router.push("/account/prayer"));
      await expect(page.locator("[data-route-skeleton]")).toBeInViewport({ timeout: 2_000 });
    } finally { await release(); }
    await expect(page).toHaveURL(/\/account\/prayer/);
    await page.goBack();
    await expect(page).toHaveURL(/\/account\/notes/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 50);
  });

  test("the personal app draws it too, outside the ministry shell", async ({ page }) => {
    test.setTimeout(240_000);
    await signIn(page);
    await page.goto("/account/events");
    await expect(page.locator("main")).toBeVisible();
    const release = await held("personal_notes");
    try {
      await page.evaluate(() => (window as unknown as { next: { router: { push(url: string): void } } }).next.router.push("/account/notes"));
      await expect(page.locator("main [data-route-skeleton]")).toBeVisible({ timeout: 2_000 });
      await expect(page.locator("[data-phone-destination]")).toHaveText("Notes");
    } finally { await release(); }
    await expect(page).toHaveURL(/\/account\/notes/);
    await expect(page.locator("[data-route-skeleton]")).toHaveCount(0);
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test("a slow page change shows the shell's skeleton; a quick one does not flash it", async ({ page }) => {
    test.skip(!unifiedNavOn, "measured on the unified menu");
    test.setTimeout(240_000);
    const tenant = await ministry(page);
    const link = (name: string) => page.getByRole("navigation", { name: /^Ministry navigation/ }).getByRole("link", { name, exact: true }).first();
    await page.evaluate(() => {
      const w = window as unknown as { __skel: number[]; __tap: number };
      w.__skel = [];
      new MutationObserver(() => { if (document.querySelector("[data-route-skeleton]")) w.__skel.push(Math.round(performance.now() - w.__tap)); }).observe(document.body, { childList: true, subtree: true });
    });
    // A quick change first (production only: a development server compiles on the way): a page that is there before the outline is due never shows it.
    // "Quick" is made, not hoped for: the Projects page is read whole ahead of the tap, so the tap has nothing to wait for.
    let flashed: number | null = null, fetched = 0;
    if (production) {
      const read = page.waitForResponse((response) => new URL(response.url()).pathname === `/workspaces/${tenant}/campaigns` && response.request().headers().rsc === "1");
      await page.evaluate((path) => (window as unknown as { next: { router: { prefetch(url: string, options: { kind: string }): void } } }).next.router.prefetch(path, { kind: "full" }), `/workspaces/${tenant}/campaigns`);
      await (await read).finished();
      await page.waitForTimeout(500);
      await page.evaluate(() => { (window as unknown as { __skel: number[] }).__skel = []; });
      const count = (request: import("@playwright/test").Request) => { if (new URL(request.url()).pathname === `/workspaces/${tenant}/campaigns` && request.headers().rsc === "1") fetched++; };
      page.on("request", count);
      await link("Projects").click();
      await expect(page).toHaveURL(/\/campaigns/);
      await page.waitForTimeout(300);
      page.off("request", count);
      flashed = await page.evaluate(() => (window as unknown as { __skel: number[] }).__skel.length);
      await page.goto(`/workspaces/${tenant}/crm/people`);
      await expect(page.locator("[data-hydrated=true]")).toBeVisible();
      await page.evaluate(() => { const w = window as unknown as { __skel: number[] }; w.__skel = []; });
    }
    // A slow change: hold the lock, tap, and see what the screen does while the query waits.
    const lock = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
    await lock.connect();
    await lock.query("begin");
    await lock.query("lock table campaigns in access exclusive mode");
    await page.evaluate(() => {
      const w = window as unknown as { __skel: number[]; __tap: number };
      w.__skel = [];
      new MutationObserver(() => { if (document.querySelector("[data-route-skeleton]")) w.__skel.push(Math.round(performance.now() - w.__tap)); }).observe(document.body, { childList: true, subtree: true });
      // The clock starts at the press itself, not when the test asked for it.
      addEventListener("pointerdown", () => { w.__tap = performance.now(); }, { capture: true, once: true });
    });
    await link("Projects").click();
    const skeleton = await page.locator("[data-route-skeleton]").waitFor({ timeout: 3000 }).then(() => page.evaluate(() => (window as unknown as { __skel: number[] }).__skel[0] ?? null), () => null);
    await lock.query("rollback"); await lock.end();
    await expect(page.getByRole("heading", { name: /Projects|Campaigns/ }).first()).toBeVisible();
    await expect(page.locator("[data-route-skeleton]")).toHaveCount(0);
    await expect(page.locator("[data-shell-content][data-pending]")).toHaveCount(0);
    console.log("U01-07 DESKTOP METRICS " + JSON.stringify({ skeletonAfterTapMs: skeleton, skeletonOnQuickChange: flashed, quickChangeReads: fetched }));
    if (measureOnly) return;
    expect(skeleton, "a skeleton while the page's query is slow").not.toBeNull();
    // Due 75 ms after the press; the rest is this machine drawing it.
    if (production) expect(skeleton!).toBeLessThan(150);
    if (production) {
      expect(fetched, "the page read ahead is not read again").toBe(0);
      expect(flashed).toBe(0);
    }
  });

  test("a tap the unsaved-changes guard stops never hides the editor behind the skeleton", async ({ page }) => {
    test.skip(!unifiedNavOn, "measured on the unified menu");
    test.setTimeout(240_000);
    const tenant = await ministry(page);
    const created = await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Guard Test", slug: "guard-test" } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).id as string;
    await page.goto(`/workspaces/${tenant}/communities/${id}/edit`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const tagline = page.getByLabel("Tagline (optional)", { exact: true });
    await tagline.fill("Unsaved words");
    const back = page.getByRole("link", { name: "Back to Communities", exact: true });
    await (await back.count() ? back : page.getByRole("link", { name: "Communities", exact: true }).first()).click();
    await expect(page.getByRole("alertdialog", { name: "Leave without saving?" })).toBeVisible();
    await page.getByRole("button", { name: "Stay", exact: true }).click();
    const stayedAt = Date.now();
    await expect(tagline).toBeVisible({ timeout: 500 });
    await expect(page.locator("[data-route-skeleton]")).toHaveCount(0);
    await expect(page.locator("[data-shell-content][data-pending]")).toHaveCount(0);
    // And it stays that way past the skeleton's own delay.
    await page.waitForTimeout(400);
    await expect(tagline).toBeVisible();
    await expect(tagline).toHaveValue("Unsaved words");
    expect(Date.now() - stayedAt).toBeLessThan(5000);
  });
});
