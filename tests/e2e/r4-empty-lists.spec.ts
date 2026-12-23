import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// A new ministry's empty tools on the narrowest phones: the search stays, Store's start steps keep off the empty card, Files offers Upload.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

test("empty Courses, Store and Files at 390 and 320", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, main = page.locator("main");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${root}/courses`);
    await expect(main.getByRole("searchbox", { name: "Search courses…" })).toBeVisible();
    await page.goto(`${root}/products`);
    const search = main.getByRole("searchbox"), card = main.locator('[data-slot="empty"]').filter({ visible: true });
    await expect(search).toBeVisible();
    const steps = (await card.evaluate((node) => (node.previousElementSibling as HTMLElement).lastElementChild!.getBoundingClientRect().bottom)), empty = (await card.boundingBox())!;
    expect(empty.y - steps, `gap under the setup steps at ${width}`).toBeGreaterThanOrEqual(15);
    await page.screenshot({ path: `${dir}/empty-store-${width}.png`, fullPage: true });
    await page.goto(`${root}/files`);
    await page.waitForLoadState("networkidle");
    await main.locator('[data-slot="empty"]').filter({ visible: true }).getByRole("button", { name: "Upload" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  }
});
