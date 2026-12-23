import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// Pictures of the notifications sheet with the demo ministry (synthetic), phone and desktop; written to audit-shots/ and never committed.
const read = (suffix: string) => readFileSync(`${process.env.HARVEST_E2E_MAILBOX}${suffix}`, "utf8");
test("notifications picture", async ({ page }) => {
  test.setTimeout(600_000);
  const email = await signIn(page, "notice-owner@example.test");
  const seed = spawnSync("npx", ["tsx", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], { encoding: "utf8", env: { ...process.env, ...JSON.parse(read(".crm-keys")), HARVEST_DEMO_SEED: "1", HARVEST_ENV: "test", DATABASE_URL: read(".database"), HARVEST_DEMO_ADMIN_URL: read(".admin"), HARVEST_DEMO_OWNER_EMAIL: email } });
  const tenant = JSON.parse(seed.stdout.trim().split("\n").at(-1)!).tenantId as string;
  for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/home`, { timeout: 120_000 });
    const bell = page.getByRole("button", { name: /^Notifications, \d+ unread/ }).locator("visible=true").first();
    await expect(bell).toBeVisible({ timeout: 60_000 });
    await expect(async () => { await bell.click(); await expect(page.locator("[data-phone-notifications-page] [data-notification-rows]").first()).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 60_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `audit-shots/notifications-${name}-${mode}.png` });
  }
});
