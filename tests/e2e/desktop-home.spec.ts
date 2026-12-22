import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The free app's desktop Home: the phone Home's content in the member shell's sidebar (founder, 22 Dec 2026). Synthetic data only.
// Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string) {
  for (const width of [1280, 1440]) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png`, fullPage: true });
  }
}

test("desktop Home: the phone Home's content in the member shell, empty then filled", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, `desktop-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/welcome");

  const home = page.locator("[data-personal-home-body]:visible");
  await expect(page.getByRole("heading", { name: "Welcome to Harvest", level: 1 })).toHaveCount(1);
  await expect(page.locator("[data-home-greeting]:visible")).toContainText("Paul");
  await expect(home.locator("[data-home-church] a")).toHaveText("Find a church");
  await expect(home.locator('[data-home-group="favorites"]')).toBeVisible();
  await expect(home.locator("[data-home-serving]")).toHaveCount(0);

  // The sidebar reaches what the phone's app grid reaches, by name (its tooltip); no Serving for a person with no shift.
  const rail = page.locator('[data-slot="sidebar"]:visible');
  for (const [name, href] of [["Home", "/account/welcome"], ["Discover", "/discover"], ["Bible", "/bible"], ["Library", "/account/resources"], ["Learning", "/account/learning"], ["Notes", "/account/notes"],
    ["Events", "/account/events"], ["Prayer", "/account/prayer"], ["Churches", "/account/churches"], ["Calendar", "/account/calendar"], ["Settings", "/account/preferences"], ["Your profile", "/account/profile"], ["Communities", "/account/communities"]] as const)
    await expect(rail.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  await expect(rail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Serving", exact: true })).toHaveCount(0);
  await audit(page, "desktop-home-empty");

  // Customize Home works at this width too.
  await home.getByRole("button", { name: "Customize Home" }).last().click();
  const sheet = page.getByRole("dialog", { name: "Customize Home" });
  await sheet.locator('[data-home-customize-app="calendar"]').click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(home.locator('[data-home-favorite="calendar"]')).toBeVisible();

  // With a shift of their own: the Home row and the sidebar entry, which marks itself rather than Library.
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Grace Church ${randomUUID().slice(0, 6)}`, audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const roleId = (await (await page.request.post(api, { headers, data: { action: "role", name: "Welcome team" } })).json()).id as string;
  const startsAt = new Date(Date.now() + 3 * 86_400_000);
  const slotId = (await (await page.request.post(api, { headers, data: { action: "slot", roleId, title: "Sunday welcome", needed: 2, startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + 3_600_000).toISOString() } })).json()).id as string;
  const userId = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  expect((await page.request.post(api, { headers, data: { action: "assign", slotId, userId } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  await expect(home.locator("[data-home-serving] a")).toContainText("Welcome team");
  await audit(page, "desktop-home-filled");
  await rail.getByRole("link", { name: "Serving", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/serving$/);
  await expect(rail.getByRole("link", { name: "Serving", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Library", exact: true })).not.toHaveAttribute("aria-current", "page");
});
