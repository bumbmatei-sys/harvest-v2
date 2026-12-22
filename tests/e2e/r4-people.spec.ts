import { execFile } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, People (the founder's navigation reference `peoplePage`): the title, a search pill and ••• (the filter lives behind •••, no filter button beside the search),
// the chips (All, the ministry's tags, Follow-ups, Starred), and flat avatar rows. Follow-ups is the real `follow_up` filter. Demo ministry seed and the local test database only.
// Screenshots go to R4_SHOTS (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function seedDemo(email: string) {
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const [database, admin, keys] = await Promise.all(["database", "admin", "crm-keys"].map((suffix) => readFile(`${mailbox}.${suffix}`, "utf8")));
  const { stdout } = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], {
    env: { ...process.env, ...JSON.parse(keys), NODE_ENV: "test", HARVEST_ENV: "test", HARVEST_DEMO_SEED: "1", DATABASE_URL: database, HARVEST_DEMO_ADMIN_URL: admin, HARVEST_DEMO_OWNER_EMAIL: email },
    timeout: 240_000 });
  return JSON.parse(stdout.trim().split("\n").at(-1)!) as { tenantId: string };
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("People on phones: chips with Follow-ups, flat rows, the filter behind •••", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const email = await signIn(page);
  const { tenantId } = await seedDemo(email);
  const root = `/workspaces/${tenantId}`, main = page.locator("main");
  // Two people get an open follow-up case (direct rows, as the follow-up specs do; the parents are not needed here).
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  let followed: string[] = [];
  try {
    const { rows } = await admin.query<{ id: string; name: string }>("select id, name from contacts where tenant_id = $1 order by name limit 2", [tenantId]);
    followed = rows.map((row) => row.name);
    await admin.query("set session_replication_role = replica");
    for (const row of rows) await admin.query("insert into followup_cases (tenant_id, campaign_id, response_id, contact_id, state) values ($1, gen_random_uuid(), gen_random_uuid(), $2, 'requested')", [tenantId, row.id]);
    await admin.query("set session_replication_role = origin");
  } finally { await admin.end(); }

  await page.goto(`${root}/crm/people`);
  const chips = main.getByRole("navigation", { name: "Show" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Partner", "Volunteer", "Follow-ups", "Starred"]);
  // No filter button beside the search; the ••• sheet has Sort & filter.
  await expect(main.getByRole("button", { name: "Filters", exact: true })).toHaveCount(0);
  await expect(main.locator("[data-phone-rows]")).toBeVisible();
  // Flat rows: no card behind them.
  expect(await main.locator("[data-phone-rows]").evaluate((list) => getComputedStyle(list).backgroundColor)).toMatch(/^rgba\(0, 0, 0, 0\)$|^transparent$/);
  // Gradient avatars (the mockup's four tones), light text.
  const tones = await main.locator("[data-phone-rows] [data-avatar-tone]").evaluateAll((nodes) => new Set(nodes.map((node) => getComputedStyle(node).backgroundImage)).size);
  expect(tones).toBeGreaterThan(1);
  // Every row ends with the viewer's star (founder decision, 21 Dec 2026), never a chevron.
  await expect(main.locator("[data-phone-rows] li [data-person-star]")).toHaveCount(await main.locator("[data-phone-rows] li").count());
  await audit(page, "people");
  // A row opens the reference's person sheet: the name card and the action rows. Back closes it first.
  const first = main.locator("[data-phone-rows] li a").first(), name = (await first.locator("span.truncate").first().innerText()).trim();
  const peek = page.locator("[data-person-sheet]");
  await first.click();
  await expect(peek.getByRole("heading", { name })).toBeVisible();
  // Opening the sheet is not a page change: the list stays behind it, never the route skeleton (which waits 120 ms).
  await page.waitForTimeout(500);
  await expect(page.locator("[data-route-skeleton]")).toHaveCount(0);
  for (const row of ["Send email", "Add note", "Schedule follow-up", "Record gift"]) await expect(peek.getByText(row)).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft((await new AxeBuilder({ page }).include("[data-person-sheet]").analyze()).violations.map((v) => v.id), `person sheet ${mode} axe`).toEqual([]);
    expect.soft(await smallTouchTargets(page, { scope: "[data-person-sheet]", heightOnly: true }), `person sheet ${mode} targets`).toEqual([]);
    await page.screenshot({ path: `${dir}/person-sheet-390-${mode}.png` });
  }
  await scheme(page, "light");
  await page.goBack();
  await expect(peek).toHaveCount(0);
  await expect(page).toHaveURL(/crm\/people$/);
  // A form opens in place of the sheet with this person filled in.
  await first.click();
  await peek.getByRole("button", { name: /Schedule follow-up/ }).click();
  await expect(page.getByRole("dialog", { name: "Follow-up" })).toContainText(name);
  await page.keyboard.press("Escape");
  await first.click();
  await peek.getByRole("button", { name: /Record gift/ }).click();
  await expect(page.getByRole("dialog").locator("[data-gift-person]")).toHaveText(name);
  await page.keyboard.press("Escape");
  // The name card opens the full page, and Back from there returns to the list.
  await first.click();
  await peek.locator("[data-person-card]").click();
  await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(main.getByRole("button", { name: /Schedule follow-up/ })).toBeVisible();
  await audit(page, "person");
  await page.goBack();
  await expect(main.locator("[data-phone-rows]")).toBeVisible();

  await chips.getByRole("button", { name: "Follow-ups" }).click();
  await expect(page).toHaveURL(/follow_up(~|%7E)is(~|%7E)true/);
  await expect(chips.getByRole("button", { name: "Follow-ups" })).toHaveAttribute("aria-pressed", "true");
  await expect(main.locator("[data-phone-rows] li")).toHaveCount(2);
  for (const name of followed) await expect(main.locator("[data-phone-rows] li", { hasText: name })).toBeVisible();
  // The edited-list bar (Save as new list / Reset) is not drawn on the screen: the ••• sheet has those actions.
  await expect(main.getByRole("button", { name: "Save as new list" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Reset", exact: false })).toHaveCount(0);
  await audit(page, "people-followups");

  await main.locator("[data-phone-more]").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "Save as new list" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Reset/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Sort & filter" })).toBeVisible();
  await sheet.getByRole("button", { name: "Sort & filter" }).click();
  await expect(page.getByRole("dialog", { name: "Sort & filter" })).toBeVisible();
});
