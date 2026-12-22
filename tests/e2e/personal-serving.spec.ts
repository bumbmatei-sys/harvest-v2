import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Serving (missing-screens reference, Personal → Serving): a person's own roster shifts across ministries. Synthetic data only. Screenshots go to R5_SHOTS
// (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
}

test("Serving: empty, then the person's own shift with its details", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `serving-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/serving");
  await expect(page.getByRole("heading", { name: "Serving", level: 1 })).toBeVisible();
  await expect(page.getByText("No shifts yet")).toBeVisible();
  await audit(page, "serving-empty");

  // Seed through the roster's own API: the person's ministry, a team, two shifts they sign themselves up for.
  const name = `Grace Church ${randomUUID().slice(0, 6)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const roleId = (await (await page.request.post(api, { headers, data: { action: "role", name: "Welcome team" } })).json()).id as string;
  for (const [title, inDays] of [["Sunday welcome", 3], ["Midweek prayer evening", 5]] as const) {
    const startsAt = new Date(Date.now() + inDays * 86_400_000), endsAt = new Date(startsAt.getTime() + 3_600_000);
    const slotId = (await (await page.request.post(api, { headers, data: { action: "slot", roleId, title, needed: 2, open: true, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() } })).json()).id as string;
    expect((await page.request.post(api, { headers, data: { action: "signup", slotId } })).ok()).toBe(true);
  }

  await page.goto("/account/serving");
  const rows = page.getByTestId("serving-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Welcome team");
  await expect(rows.first()).toContainText(name);
  await audit(page, "serving-list");

  await page.getByRole("searchbox", { name: "Search serving" }).fill("nothing like this");
  await expect(page.getByText("No matching shifts")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await rows.first().click();
  const detail = page.locator("[data-serving-detail]");
  await expect(detail.getByRole("heading", { name: "Welcome team" })).toBeVisible();
  await expect(detail).toContainText("Sunday welcome");
  await audit(page, "serving-detail", "[data-serving-detail]");
});
