import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Pin to Home from a tool's ••• sheet: the same pins as the app grid's Edit mode, saved for this person in this ministry.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

test("a tool is pinned to Home and unpinned from its ••• sheet", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const pins = async () => ((await (await page.request.get(`/api/workspaces/${tenant}/home-layout`)).json()) as { favorites: string[] | null }).favorites;
  const main = page.locator("main"), sheet = page.getByRole("dialog"), pin = sheet.locator("[data-pin-home]");
  await page.goto(`/workspaces/${tenant}/courses`);
  await main.locator("[data-phone-more]").click();
  await expect(pin).toHaveText("Pin to Home");
  expect((await pin.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await page.screenshot({ path: `${dir}/pin-390.png` });
  await pin.click();
  // The church's default pins stay, with Courses after them.
  await expect.poll(pins).toEqual(["people", "calendar", "giving", "communities", "courses"]);
  await main.locator("[data-phone-more]").click();
  await expect(pin).toHaveText("Unpin from Home");
  await pin.click();
  await expect.poll(pins).toEqual(["people", "calendar", "giving", "communities"]);
  // It is still pinned or not after a reload.
  await page.reload();
  await main.locator("[data-phone-more]").click();
  await expect(pin).toHaveText("Pin to Home");
});
