import { mkdir } from "node:fs/promises";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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
  await expect(rail.locator("[data-rail-sign-out]")).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Continue to free resources" })).toHaveCount(0);
  // The church row stands beside the verse, and the two are the same height.
  const verseBox = (await home.locator("[data-home-verse]").boundingBox())!, side = (await home.locator("[data-home-side]").boundingBox())!;
  expect(Math.abs(verseBox.height - side.height)).toBeLessThanOrEqual(2);
  expect(side.x).toBeGreaterThan(verseBox.x + verseBox.width);
  await audit(page, "desktop-home-empty");

  // Customize Home works at this width too.
  // Greeting first, then Customize beside the bell; nothing left over at the foot; sign out sits under the profile.
  // The words one, beside the bell (the other is the Favorites group's +).
  await page.locator("[data-personal-home]").getByRole("button", { name: "Customize Home" }).filter({ visible: true, hasText: "Customize Home" }).click();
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
  // And a course, a community, an event and a saved item, all made up.
  const stamp = randomUUID().slice(0, 8), catalog = `/api/workspaces/${tenant}/catalog`, communities = `/api/workspaces/${tenant}/communities`;
  const community = (await (await page.request.post(communities, { headers, data: { name: "Young Adults", slug: `home-${stamp}` } })).json()) as { id: string; version: number };
  const settings = (await (await page.request.patch(`${communities}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json()) as { version: number };
  expect((await page.request.post(`${communities}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.post(`/api/communities/home-${stamp}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Start here" }] }] };
  const course = (await (await page.request.post(catalog, { headers, data: { kind: "course", slug: `walk-${stamp}`, title: "Walking with God", visibility: "unlisted", sections: [{ title: "Week one", lessons: [{ title: "Prayer", body, published: true }] }] } })).json()) as { id: string; version: number };
  expect((await page.request.put(`${catalog}/${course.id}/state`, { headers, data: { version: course.version, state: "published" } })).ok()).toBe(true);
  expect((await page.request.post(`/api/catalog/walk-${stamp}/enrolment`, { headers })).ok()).toBe(true);
  const eventId = randomUUID(), starts = Date.now() + 2 * 86_400_000;
  expect((await page.request.put(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null,
    joinUrl: "https://meet.example.test/sunday", startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);
  const db = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await db.connect();
  try { await db.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]); } finally { await db.end(); }
  expect((await page.request.patch(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  const prayer = (await (await page.request.post("/api/account/prayers", { headers, data: { action: "create", title: "Peace for family", body: "" } })).json()) as { id: string };
  expect((await page.request.post("/api/account/pins", { headers, data: { itemType: "prayer", itemId: prayer.id } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  await expect(home.locator("[data-home-serving] a")).toContainText("Welcome team");
  await expect(home.locator('[data-home-group="myCommunities"]')).toContainText("Young Adults");
  await expect(home.locator("[data-home-continue]")).toBeVisible();
  await expect(home.locator('[data-home-group="upcomingEvents"]')).toContainText("Sunday gathering");
  await expect(home.locator('[data-home-group="recentlySaved"]')).toContainText("Peace for family");
  await audit(page, "desktop-home-filled");
  await rail.getByRole("link", { name: "Serving", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/serving$/);
  await expect(rail.getByRole("link", { name: "Serving", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Library", exact: true })).not.toHaveAttribute("aria-current", "page");
});
