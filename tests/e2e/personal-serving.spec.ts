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

test("Serving: empty, then the person's own shift with its details", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `serving-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/serving");
  await expect(page.getByRole("heading", { name: "Serving", level: 1 })).toBeVisible();
  await expect(page.getByText("No shifts yet")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search serving" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Your shifts" })).toBeVisible();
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

  // A shift in progress and one that ended: assigned by the owner (nobody can sign up for a shift that has started).
  const userId = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  for (const [title, startHours] of [["Food pantry now", -0.5], ["Last week's welcome", -7 * 24]] as const) {
    const startsAt = new Date(Date.now() + startHours * 3_600_000), endsAt = new Date(startsAt.getTime() + 3_600_000);
    const slotId = (await (await page.request.post(api, { headers, data: { action: "slot", roleId, title, needed: 2, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() } })).json()).id as string;
    const assigned = await page.request.post(api, { headers, data: { action: "assign", slotId, userId } });
    expect(assigned.ok(), await assigned.text()).toBe(true);
  }
  await page.reload();
  const now = rows.filter({ hasText: "Now" });
  await expect(now).toHaveCount(1);
  await audit(page, "serving-now");
  const past = page.locator('[data-home-group="serving-past"]');
  await expect(past.getByTestId("serving-row")).toHaveCount(1);
  await past.scrollIntoViewIfNeeded();
  await audit(page, "serving-past");
  const heading = past.getByRole("button", { name: "Past 30 days" });
  await heading.click();
  await expect(past.getByTestId("serving-row")).toHaveCount(0);
  await heading.click();
  await expect(past.getByTestId("serving-row")).toHaveCount(1);

  await page.getByRole("searchbox", { name: "Search serving" }).fill("nothing like this");
  await expect(page.getByText("No matching shifts")).toBeVisible();
  await expect(page.locator('[data-home-group="serving-coming"]')).toBeVisible();
  await audit(page, "serving-no-match");
  await page.getByRole("button", { name: "Clear search" }).click();
  // The shift in progress is first; the Sunday one follows it.
  await page.locator('[data-home-group="serving-coming"]').getByTestId("serving-row").nth(1).click();
  const detail = page.locator("[data-serving-detail]");
  await expect(detail.getByRole("heading", { name: "Welcome team" })).toBeVisible();
  await expect(detail).toContainText("Sunday welcome");
  await audit(page, "serving-detail", "[data-serving-detail]");

  // "I can't serve" asks the ministry, after a confirm step.
  await detail.getByRole("button", { name: "I can’t serve" }).click();
  await audit(page, "serving-cant-confirm", "[role=alertdialog]");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(detail).toHaveCount(0);
  await page.locator('[data-home-group="serving-coming"]').getByTestId("serving-row").nth(1).click();
  await expect(detail).toContainText("Waiting for your ministry to reply");
  await expect(detail.getByRole("button", { name: "I can’t serve" })).toHaveCount(0);
  await audit(page, "serving-decline-pending", "[data-serving-detail]");
  await page.keyboard.press("Escape");

  // An open shift: listed apart, signed up to from its sheet, then among the person's own.
  const startsAt = new Date(Date.now() + 9 * 86_400_000), endsAt = new Date(startsAt.getTime() + 3_600_000);
  expect((await page.request.post(api, { headers, data: { action: "slot", roleId, title: "Parking help", needed: 2, open: true, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() } })).ok()).toBe(true);
  await page.reload();
  const openGroup = page.locator('[data-home-group="serving-open"]');
  await expect(openGroup.getByTestId("serving-row")).toHaveCount(1);
  await audit(page, "serving-open");
  await openGroup.getByTestId("serving-row").click();
  await expect(detail).toContainText("Parking help");
  await audit(page, "serving-signup", "[data-serving-detail]");
  await detail.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("You’re signed up")).toBeVisible();
  await expect(openGroup).toHaveCount(0);
  await expect(page.locator('[data-home-group="serving-coming"]').getByTestId("serving-row")).toHaveCount(4);

  // The last place is taken from another account while the sheet is open: the message stays in the sheet.
  const late = new Date(Date.now() + 11 * 86_400_000);
  const lastId = (await (await page.request.post(api, { headers, data: { action: "slot", roleId, title: "Last place", needed: 1, open: true, startsAt: late.toISOString(), endsAt: new Date(late.getTime() + 3_600_000).toISOString() } })).json()).id as string;
  await page.reload();
  await openGroup.getByTestId("serving-row").click();
  const context = await browser.newContext({ baseURL: origin });
  try {
    const other = await context.newPage(), email = `serving-other-${randomUUID()}@example.invalid`;
    await signIn(other, email);
    expect((await other.request.put("/api/account/profile", { headers, data: { name: "Ana Pop", locale: null, cityRegion: null } })).ok()).toBe(true);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "member" } })).status()).toBe(200);
    expect((await other.request.post(api, { headers, data: { action: "signup", slotId: lastId } })).ok()).toBe(true);
  } finally { await context.close(); }
  await detail.getByRole("button", { name: "Sign up" }).click();
  await expect(detail.getByRole("alert")).toContainText("This shift is full.");
  await expect(detail.getByRole("button", { name: "Sign up" })).toHaveCount(0);
  await audit(page, "serving-full", "[data-serving-detail]");
});
