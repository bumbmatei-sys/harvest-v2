import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "./helpers/test";

// Pictures of the ministry Home on desktop with the demo ministry (synthetic), written to audit-shots/ and never committed.
import { signIn } from "./helpers/session";

const read = (suffix: string) => readFileSync(`${process.env.HARVEST_E2E_MAILBOX}${suffix}`, "utf8");
test("home picture", async ({ page }) => {
  test.setTimeout(600_000);
  const email = await signIn(page, "home-owner@example.test");
  const seed = spawnSync("npx", ["tsx", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], { encoding: "utf8", env: { ...process.env, ...JSON.parse(read(".crm-keys")), HARVEST_DEMO_SEED: "1", HARVEST_ENV: "test", DATABASE_URL: read(".database"), HARVEST_DEMO_ADMIN_URL: read(".admin"), HARVEST_DEMO_OWNER_EMAIL: email } });
  const tenant = JSON.parse(seed.stdout.trim().split("\n").at(-1)!).tenantId as string;
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const width of [1280, 1440]) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/home`, { timeout: 120_000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(3000);
    // The page scrolls inside the frame: make the window as tall as its content for one full picture.
    const height = await page.evaluate(() => { const main = document.getElementById("main-content")!; return Math.ceil(innerHeight + main.scrollHeight - main.clientHeight); });
    await page.setViewportSize({ width, height: Math.min(height, 2400) });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `audit-shots/home-desktop-${width}-${mode}.png` });
  }
});
