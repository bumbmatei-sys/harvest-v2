import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";
import { settleForAxe } from "./helpers/settle";

// The team's Home, Ministries, Team and History (harvest-team drawing), phone and computer, light and dark.
async function look(page: Page, name: string) {
  await settleForAxe(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  if (process.env.TEAM_SHOTS) await page.screenshot({ path: `${process.env.TEAM_SHOTS}/s-${name}.png` });
}

test("an owner sees Home, a ministry, the team and the history", async ({ page }) => {
  test.setTimeout(600_000);
  const email = `staff-screens-${randomUUID()}@example.test`;
  await signIn(page, email);
  const admin = await discoverAdmin();
  try {
    await admin.q("update users set name = 'Daniel Park' where email = $1", [email]);
    const [me] = await admin.q<{ id: string }>("select id from users where email = $1", [email]);
    const tenant = randomUUID(), name = `Grace Church ${tenant.slice(0, 4)}`;
    await admin.q("select set_config('app.platform_ministries', 'on', false)");
    await admin.q("insert into workspaces(tenant_id, name, created_by) values ($1, $2, $3)", [tenant, name, me!.id]);
    await admin.q("insert into ministry_plans(tenant_id, plan) values ($1, 'pro')", [tenant]);
    await admin.grantStaff(email, "owner");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/platform");
    await expect(page.locator("[data-staff-hero]")).toContainText("Daniel", { timeout: 180_000 });
    await look(page, "home-desk");
    await page.goto("/platform/ministries");
    await page.getByRole("searchbox", { name: "Search ministries" }).fill(name);
    await page.getByRole("searchbox", { name: "Search ministries" }).press("Enter");
    await expect(page.locator("[data-staff-ministries] li")).toHaveCount(1, { timeout: 180_000 });
    await look(page, "ministries-desk");
    await page.getByRole("link", { name }).click();
    await expect(page.locator("[data-staff-ministry]")).toContainText("Public page", { timeout: 180_000 });
    await look(page, "ministry-desk");
    await page.goto("/platform/team");
    await expect(page.locator("[data-staff-team]")).toContainText("Daniel Park", { timeout: 180_000 });
    await look(page, "team-desk");
    await page.getByRole("button", { name: "Add someone" }).click();
    await page.getByRole("textbox", { name: "Email" }).fill("joel@example.test");
    await look(page, "add-desk");
    await page.getByRole("button", { name: "Invite" }).click();
    await expect(page.locator("[data-staff-link]")).toHaveValue(/\/platform\/join\?invite=/, { timeout: 180_000 });
    await page.getByRole("button", { name: "Close" }).first().click();
    await expect(page.locator("[data-staff-invited]")).toContainText("joel@example.test", { timeout: 180_000 });
    await page.goto("/platform/history");
    await expect(page.locator("[data-staff-history]").first()).toContainText(`Opened ${name}`, { timeout: 180_000 });
    await look(page, "history-desk");

    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path, shot, marker] of [["/platform/home", "home", "[data-staff-hero]"], ["/platform/ministries", "ministries", "[data-staff-ministries]"],
      [`/platform/ministries/${tenant}`, "ministry", "[data-staff-ministry]"], ["/platform/team", "team", "[data-staff-team]"], ["/platform/history", "history", "[data-staff-history]"]] as const) {
      await page.goto(path);
      await expect(page.locator(marker).first()).toBeVisible({ timeout: 180_000 });
      await look(page, shot);
    }
    await page.goto("/platform/team");
    await page.getByRole("button", { name: "Add someone" }).click();
    await look(page, "add");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/platform/home");
    await expect(page.locator("[data-staff-hero]")).toBeVisible({ timeout: 180_000 });
    await look(page, "home-dark");
  } finally { await admin.end(); }
});
