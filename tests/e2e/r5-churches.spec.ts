import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// R5-6 Churches (navigation reference, Personal → Churches): the verified directory as a list with All and Following chips, a search, a detail sheet and Follow / Unfollow.
// Synthetic data only; staff verification is an ops step done on the privileged connection. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Churches: list the verified directory, follow and unfollow, search", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const admin = await discoverAdmin();
  const suffix = randomUUID().slice(0, 6);
  const names = { grace: `Grace Church ${suffix}`, hope: `Hope Fellowship ${suffix}` };
  try {
    for (const [name, city, times] of [[names.grace, "Orlando", ["Sunday 10:00"]], [names.hope, "Winter Park", ["Sunday 11:00"]]] as const) {
      // One ministry per person: each church has its own signed-in owner.
      const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      const owner = await context.newPage();
      await signIn(owner, `r5c-${randomUUID()}@example.invalid`);
      expect((await owner.request.put("/api/account/profile", { headers, data: { name: "Ruth Lane", locale: null, cityRegion: null } })).ok()).toBe(true);
      const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
      const profile = await owner.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
        locations: [{ name: "Main", address1: "1 Example Road", city, region: "Florida", country: "GB", serviceTimes: [...times], primary: true, visibility: "public" }] } });
      expect(profile.ok(), await profile.text()).toBe(true);
      expect((await owner.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true } })).ok()).toBe(true);
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      await context.close();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, `r5c-${randomUUID()}@example.invalid`);
    await page.goto("/account/churches");
    const rows = page.getByTestId("church-row");
    await expect(page.getByRole("heading", { name: "Churches", level: 1 })).toBeVisible();
    await expect(rows.filter({ hasText: names.grace })).toContainText("Orlando, Florida · Sunday 10:00");
    await expect(rows.filter({ hasText: names.hope })).toBeVisible();
    const chips = page.getByRole("navigation", { name: "Church filters" });
    await chips.getByRole("button", { name: "Following" }).click();
    await expect(page.getByText("You are not following any church")).toBeVisible();
    await chips.getByRole("button", { name: "All" }).click();
    await audit(page, "churches-list");

    // ••• has the tool's place in Settings.
    await page.locator("main [data-phone-more]:visible").click();
    await page.getByRole("dialog").getByRole("link", { name: "Application settings" }).click();
    await expect(page).toHaveURL(/\/account\/preferences\/apps\/churches$/);
    await expect(page.getByRole("heading", { name: "Coming soon" })).toBeVisible();
    await audit(page, "churches-settings");
    // Only the personal tools have a place here.
    expect((await page.request.get("/account/preferences/apps/nope")).status()).toBe(404);
    await page.goto("/account/churches");

    // Detail sheet, then follow.
    await rows.filter({ hasText: names.hope }).click();
    const detail = page.locator("[data-church-detail]");
    await expect(detail.getByRole("heading", { name: names.hope })).toBeVisible();
    await expect(detail).toContainText("Sunday 11:00");
    await audit(page, "churches-detail", "[data-church-detail]");
    await detail.getByRole("button", { name: "Follow church" }).click();
    await expect(detail.getByRole("button", { name: "Unfollow" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rows.filter({ hasText: names.hope }).getByRole("img", { name: "Following" })).toBeVisible();
    await chips.getByRole("button", { name: "Following" }).click();
    await expect(rows).toHaveCount(1);
    await audit(page, "churches-following");
    await page.reload();
    await chips.getByRole("button", { name: "Following" }).click();
    await expect(rows.filter({ hasText: names.hope })).toBeVisible();

    // Search narrows by name or city; Unfollow empties the Following list.
    await chips.getByRole("button", { name: "All" }).click();
    await page.getByRole("searchbox", { name: "Search churches" }).fill("orlando");
    await expect(rows.filter({ hasText: names.grace })).toBeVisible();
    await expect(rows.filter({ hasText: names.hope })).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Search churches" }).fill("");
    await chips.getByRole("button", { name: "Following" }).click();
    await rows.filter({ hasText: names.hope }).click();
    await page.locator("[data-church-detail]").getByRole("button", { name: "Unfollow" }).click();
    await expect(page.locator("[data-church-detail]").getByRole("button", { name: "Follow church" })).toBeVisible();

    // Plan a visit opens its own sheet, filled in with the church, the person's next Sunday and the Sunday service time.
    await page.locator("[data-church-detail]").getByRole("button", { name: "Plan a visit" }).click();
    const visit = page.locator("[data-church-visit]");
    const [today, sunday] = await page.evaluate(() => {
      const now = new Date(), iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return [iso(now), iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - now.getDay()) % 7))];
    });
    await expect(page.getByRole("dialog", { name: "Personal event" })).toBeVisible();
    await expect(visit.getByLabel("Event name")).toHaveValue(names.hope);
    await expect(visit.getByLabel("Date")).toHaveValue(sunday);
    await expect(visit.getByLabel("Date")).toHaveAttribute("min", today);
    await expect(visit.getByLabel("Time (optional)")).toHaveValue("11:00");
    await visit.getByLabel("Time (optional)").fill("10:00");
    await audit(page, "churches-visit", "[role=dialog]");
    await visit.getByRole("button", { name: "Add to calendar" }).click();
    await expect(page.getByText("Added to your calendar")).toBeVisible();
    const calendar = await (await page.request.get(`/api/account/calendar?from=${sunday}&to=${sunday}`)).json() as { reminders: { title: string; dueOn: string; dueTime: string | null }[] };
    expect(calendar.reminders.map(({ title, dueOn, dueTime }) => ({ title, dueOn, time: dueTime?.slice(0, 5) }))).toEqual([{ title: names.hope, dueOn: sunday, time: "10:00" }]);
    await page.keyboard.press("Escape");
    await expect(page.getByText("You are not following any church")).toBeVisible();
  } finally { await admin.end(); }
});
