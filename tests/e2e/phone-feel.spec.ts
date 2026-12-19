import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// U01-07, measured on the phone (390 wide), synthetic data and the disposable test database only: the shell stays mounted across a section change, the tapped
// control answers at touch-down, and a section whose server work is slow shows a skeleton inside the shell instead of keeping the old page. The slow section is
// real: a lock on the table the Projects page reads holds its query while the layouts above it (and so the shell and the loading boundary) render.
// U01_MEASURE_ONLY=1 prints the numbers and skips the expectations (used to take the "before" numbers on the code without the change).
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, viewport: { width: 390, height: 844 }, hasTouch: true });
const measureOnly = process.env.U01_MEASURE_ONLY === "1";

test("phone feel: shell stays mounted, the tapped control answers at touch-down, a slow section shows a skeleton", async ({ page }) => {
  test.skip(!unifiedNavOn, "measured on the unified menu");
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  // Both pages are opened once first, so a development server has compiled them and the numbers are the pages' own.
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const projects = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Projects" });

  // The elements of the shell, marked now and looked up again after the change: the same nodes mean the shell was kept, not rebuilt.
  await page.evaluate(() => { Object.assign(window, { __hv: { dock: document.querySelector("[data-phone-dock]"), main: document.querySelector("#main-content"), bar: document.querySelector("[data-phone-tabs]") } }); });

  // Tap feedback: the control is dimmed while the finger is down (before the page has answered).
  const rest = await projects.evaluate((element) => getComputedStyle(element).opacity);
  await projects.hover();
  await page.mouse.down();
  await page.waitForTimeout(150);
  const pressed = await projects.evaluate((element) => getComputedStyle(element).opacity);
  await page.mouse.move(5, 5);
  await page.mouse.up();

  // A slow section: hold the lock, tap, and see what the screen does while the query waits.
  const lock = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
  await lock.connect();
  await lock.query("begin");
  await lock.query("lock table campaigns in access exclusive mode");
  const started = Date.now();
  const marks: Record<string, number> = {};
  page.on("response", (response) => { if (/_rsc=/.test(response.url()) && !("rsc" in marks)) marks.rsc = Date.now() - started; });
  await page.evaluate(() => { new MutationObserver(() => { if (document.querySelector("[data-route-skeleton]")) { (window as unknown as { __skel?: number }).__skel ??= performance.now(); } }).observe(document.body, { childList: true, subtree: true }); (window as unknown as { __tap: number }).__tap = performance.now(); });
  await projects.click();
  const skeleton = await page.locator("[data-route-skeleton]").waitFor({ timeout: 2500 }).then(() => Date.now() - started, () => null);
  const inPage = await page.evaluate(() => { const w = window as unknown as { __skel?: number; __tap: number }; return w.__skel === undefined ? null : Math.round(w.__skel - w.__tap); });
  const navigated = await page.waitForURL(/\/campaigns/, { timeout: 100 }).then(() => true, () => false);
  await lock.query("rollback"); await lock.end();
  await expect(page.getByRole("heading", { name: /Projects|Campaigns/ }).first()).toBeVisible();
  const kept = await page.evaluate(() => {
    const mark = (window as unknown as { __hv: Record<string, Element | null> }).__hv;
    return { dock: document.querySelector("[data-phone-dock]") === mark.dock, main: document.querySelector("#main-content") === mark.main, bar: document.querySelector("[data-phone-tabs]") === mark.bar };
  });
  console.log("U01-07 METRICS " + JSON.stringify({ restOpacity: rest, pressedOpacity: pressed, skeletonMs: skeleton, skeletonInPageMs: inPage, firstRscResponseMs: marks.rsc ?? null, urlChangedWhileSlow: navigated, shellKept: kept }));
  if (measureOnly) return;
  expect(kept).toEqual({ dock: true, main: true, bar: true });
  expect(Number(pressed)).toBeLessThan(Number(rest));
  expect(skeleton, "a skeleton while the section's query is slow").not.toBeNull();
  expect(skeleton!).toBeLessThan(1500);
});
