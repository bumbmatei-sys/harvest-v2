import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Bible > Plans (U04-06): approved ministry reading plans, following one and ticking off days. Synthetic data only; screenshots go to audit-shots/.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const dir = process.env.PLAN_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "main", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${mode} scrolls sideways`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

/** One approved plan of a synthetic ministry, written directly: review has its own integration tests. */
async function seedPlan(title: string) {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const tenant = randomUUID();
    await admin.query("insert into users (id, name, email) values ($1, 'Synthetic Author', $2)", [tenant, `${tenant}@example.test`]);
    await admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic Fellowship', $2)", [tenant, tenant]);
    const plan = JSON.stringify({ title, description: "Three short readings.", days: [
      { passages: [{ book: "JHN", chapter: 1, verse: 1, endVerse: 14 }], note: "Begin with the Word." },
      { passages: [{ book: "PSA", chapter: 117 }] }, { passages: [{ book: "MAT", chapter: 5, verse: 14, endVerse: 16 }] }] });
    return (await admin.query("insert into reading_plans (tenant_id, draft, published, status) values ($1, $2, $2, 'approved') returning id", [tenant, plan])).rows[0].id as string;
  } finally { await admin.end(); }
}

test("reading plans: browse, follow, tick off a day and stop", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const title = `Walk with John ${randomUUID().slice(0, 4)}`, planId = await seedPlan(title);

  // A visitor reads the plan and is asked to sign in to follow it.
  await page.goto("/bible");
  await page.locator('[data-reader-pill="plans"]:visible').click();
  await expect(page).toHaveURL(/\/bible\/plans$/);
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(new RegExp(`/bible/plans/${planId}$`));
  await expect(page.getByRole("link", { name: "Sign in to follow this plan" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(`/bible/plans/${planId}`)}`);
  await expect(page.getByRole("button", { name: /^Day \d read$/ })).toHaveCount(0);

  await signIn(page);
  await page.goto("/bible/plans");
  await audit(page, "plans");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await page.getByRole("button", { name: "Follow plan" }).click();
  await expect(page.getByRole("button", { name: "Stop following" })).toBeVisible();
  const day = page.getByRole("button", { name: "Day 2 read" });
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 of 3 days")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Day 2 read" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: "John 1:1–14" })).toHaveAttribute("href", "/bible?v=KJV&ref=JHN.1&verse=1");
  await expect(page.getByRole("link", { name: /^Psalms? 117$/ })).toHaveAttribute("href", "/bible?v=KJV&ref=PSA.117");
  await audit(page, "plan");
  await page.goto("/bible/plans");
  await expect(page.locator("[data-home-group=yours]")).toContainText("1 of 3 days");
  await audit(page, "plans-following");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await page.getByRole("button", { name: "Stop following" }).click();
  await expect(page.getByRole("button", { name: "Follow plan" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Day \d read$/ })).toHaveCount(0);
});
