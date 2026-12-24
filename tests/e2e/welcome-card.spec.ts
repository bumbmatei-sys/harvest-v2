import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { signIn, origin } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

// The one-time welcome card on the Home of a person without First steps: one line, three ways to start, closed for good on the account. Pictures go to audit-shots; never committed.
const expect = check.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const card = (page: Page) => page.locator("[data-home-welcome]:visible");

async function audit(page: Page, width: 390 | 1440) {
  mkdirSync(shots, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const html = document.documentElement; html.dataset.theme = value; html.classList.toggle("dark", value === "dark"); }, theme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${width} ${theme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${theme} sideways scroll`).toBe(true);
    if (width === 390 || theme === "light") await page.screenshot({ path: `${shots}/welcome-card-${width}-${theme}.png`, animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const html = document.documentElement; html.dataset.theme = "light"; html.classList.remove("dark"); });
}

test("a person without First steps has a welcome card that closes for good", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, `welcome-card-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Grace Member", locale: null, cityRegion: null } })).ok()).toBe(true);

  // A new account gets First steps and never the welcome card beside it.
  await page.goto("/account/welcome");
  await expect(page.locator("[data-first-steps]:visible")).toBeVisible();
  await expect(page.locator("[data-home-welcome]")).toHaveCount(0);

  // The card belongs to an account from before First steps: no state of it on the profile.
  const { user } = await (await page.request.get("/api/auth/get-session")).json() as { user: { id: string } };
  // As the person themself, on the run's own database: every run has this connection, with or without TEST_DATABASE_URL.
  const db = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.database`, "utf8")).trim() });
  await db.connect();
  try {
    await db.query("begin");
    await db.query("select set_config('app.user_id', $1, true)", [user.id]);
    expect((await db.query("update user_profiles set first_steps = null where user_id = $1", [user.id])).rowCount).toBe(1);
    await db.query("commit");
  } finally { await db.end(); }

  await page.reload();
  await expect(page.locator("[data-first-steps]")).toHaveCount(0);
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByText("Welcome to Harvest", { exact: true })).toBeVisible();
  for (const name of ["Find a church", "Read the Bible", "Discover"]) await expect(card(page).getByRole("link", { name, exact: true }), name).toBeVisible();
  // Three equal tiles side by side, at least 100px high, and the empty church row waits while the card offers the same.
  const boxes = () => card(page).locator("[data-welcome-tile]").evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect()).map((box) => ({ top: Math.round(box.top), width: Math.round(box.width), height: box.height })));
  const phone = await boxes();
  expect(new Set(phone.map((box) => box.top)).size, "one row").toBe(1);
  expect(Math.max(...phone.map((box) => box.width)) - Math.min(...phone.map((box) => box.width)), "equal widths").toBeLessThanOrEqual(1);
  expect(Math.min(...phone.map((box) => box.height))).toBeGreaterThanOrEqual(100);
  await expect(page.locator("[data-home-church]")).toHaveCount(0);
  await audit(page, 390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await expect(card(page)).toBeVisible();
  await audit(page, 1440);

  const saved = page.waitForResponse((response) => response.url().endsWith("/api/account/home-prefs") && response.request().method() === "PUT");
  await card(page).getByRole("button", { name: "Close welcome" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(page.locator("[data-home-welcome]")).toHaveCount(0);
  // The church row comes back at once.
  await expect(page.locator("[data-home-church]")).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-personal-home]")).toBeVisible();
  await expect(page.locator("[data-home-welcome]")).toHaveCount(0);
  // It stays closed whatever else the Home saves.
  expect((await page.request.put("/api/account/home-prefs", { headers: { origin }, data: { collapsedGroups: ["favorites"] } })).ok()).toBe(true);
  expect((await (await page.request.get("/api/account/home-prefs")).json()).welcomeClosed).toBe(true);
});
