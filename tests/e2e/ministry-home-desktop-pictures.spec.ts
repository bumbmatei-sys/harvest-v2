import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "./helpers/test";

// Pictures of the ministry Home with the demo ministry (synthetic): desktop at 1024, 1280 and 1440, Customize Home open, Pin to Home on a person and a project,
// and the phone; written to audit-shots/ and never committed.
import { origin, signIn } from "./helpers/session";

const read = (suffix: string) => readFileSync(`${process.env.HARVEST_E2E_MAILBOX}${suffix}`, "utf8");
test("home picture", async ({ page }) => {
  test.setTimeout(600_000);
  const email = await signIn(page, "home-owner@example.test");
  const seed = spawnSync("npx", ["tsx", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], { encoding: "utf8", env: { ...process.env, ...JSON.parse(read(".crm-keys")), HARVEST_DEMO_SEED: "1", HARVEST_ENV: "test", DATABASE_URL: read(".database"), HARVEST_DEMO_ADMIN_URL: read(".admin"), HARVEST_DEMO_OWNER_EMAIL: email } });
  const tenant = JSON.parse(seed.stdout.trim().split("\n").at(-1)!).tenantId as string;
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const width of [1024, 1280, 1440]) for (const mode of ["light", "dark"] as const) {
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
  // Customize open, then Pin to Home from a person and from a project (desktop 1440 and phone, light).
  const people = await (await page.request.get(`/api/workspaces/${tenant}/contacts`)).json() as { rows: { id: string }[] };
  const project = await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Spring outreach", type: "local_outreach" }, timeout: 120_000 })).json() as { id: string };
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(size);
    const open = async (trigger: string, target: string) => expect(async () => {
      if (!(await page.locator(target).first().isVisible())) await page.locator(`${trigger}:visible`).first().click();
      await expect(page.locator(target).first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    const shot = async (picture: string) => { await page.waitForTimeout(800); await page.screenshot({ path: `audit-shots/home-${picture}-${name}.png` }); };
    await page.goto(`/workspaces/${tenant}/home`, { timeout: 120_000 });
    if (name === "phone") { await page.waitForTimeout(3000); await shot("top"); await page.locator("[data-home-customize]").scrollIntoViewIfNeeded(); }
    await open(name === "phone" ? "[data-home-customize]" : "[data-home-customize-button]", "[data-home-reset]");
    await shot("customize");
    await page.goto(`/workspaces/${tenant}/crm/people/${people.rows[0].id}`, { timeout: 120_000 });
    await open("[data-record-more]", "[data-pin-home]");
    await shot("pin-person");
    await page.goto(`/workspaces/${tenant}/campaigns/${project.id}`, { timeout: 120_000 });
    await open("[data-project-options]", "[data-pin-home]");
    await shot("pin-project");
  }
});
