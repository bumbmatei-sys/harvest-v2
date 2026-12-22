import { unifiedNavOn } from "./helpers/unified-nav";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// U01-09, measured: after opening a record from a long list and going Back, the list is where it was left. The shell scrolls inside #main-content, which the
// browser does not restore by itself. Synthetic people only. U01_MEASURE_ONLY=1 prints the numbers and skips the expectations (the "before" numbers).
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, viewport: { width: 390, height: 844 }, hasTouch: true });
const measureOnly = process.env.U01_MEASURE_ONLY === "1";

test("returning to a long list by Back puts it back where it was", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (let index = 0; index < 45; index++) {
    expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: `Synthetic Member ${String(index).padStart(2, "0")}`, email: `member${index}@example.test` } })).ok()).toBe(true);
  }
  const list = `/workspaces/${tenant}/crm/people`;
  await page.goto(list);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const rows = page.getByRole("link", { name: /Synthetic Member/ });
  await expect(rows.first()).toBeVisible();
  const top = () => page.evaluate(() => Math.round(document.getElementById("main-content")!.scrollTop));
  await page.evaluate(() => { document.getElementById("main-content")!.scrollTop = 900; });
  await page.waitForTimeout(250);
  const left = await top();
  const target = await rows.filter({ visible: true }).nth(8);
  await target.evaluate((element) => (element as HTMLElement).click());
  // On the unified phone the row opens the person sheet first; its name card opens the full page.
  const card = page.locator("[data-person-sheet] [data-person-card]");
  if (await page.evaluate(() => window.innerWidth < 1024) && unifiedNavOn) await card.click();
  await expect(page).toHaveURL(/\/crm\/people\/[0-9a-f-]{36}/);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const started = Date.now();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${list}$`));
  let back = 0, restoredMs: number | null = null;
  for (let waited = 0; waited < 3000; waited += 50) {
    back = await top();
    if (Math.abs(back - left) <= 4) { restoredMs = Date.now() - started; break; }
    await page.waitForTimeout(50);
  }
  console.log("U01-09 METRICS " + JSON.stringify({ leftAt: left, afterBack: back, restoredMs }));
  if (measureOnly) return;
  expect(left).toBeGreaterThan(300);
  expect(Math.abs(back - left)).toBeLessThanOrEqual(4);
});

test("returning to the ledger by Back keeps the chosen type filter; a fresh visit starts clean", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const ledger = `/workspaces/${tenant}/giving/ledger?view=all`;
  await page.goto(ledger);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await tab("Expenses").click();
  await expect(tab("Expenses")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("link", { name: "Home", exact: true }).first().click();
  await expect(page).toHaveURL(/\/home|\/workspaces\/[0-9a-f-]{36}$/);
  await page.goBack();
  await expect(page).toHaveURL(/giving\/ledger/);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const afterBack = await tab("Expenses").getAttribute("aria-selected");
  // A fresh visit (a new page load, not Back) opens the unfiltered list.
  await page.goto(ledger);
  const fresh = await tab("All").getAttribute("aria-selected");
  console.log("U01-09 FILTER METRICS " + JSON.stringify({ expensesSelectedAfterBack: afterBack, allSelectedOnFreshVisit: fresh }));
  if (measureOnly) return;
  expect(afterBack).toBe("true");
  expect(fresh).toBe("true");
});
