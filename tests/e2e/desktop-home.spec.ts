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
  for (const width of [1280, 1440, 1920]) for (const mode of ["light", "dark"] as const) {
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
  // This person has closed the one-time welcome card (welcome-card.spec.ts covers it), so Home shows its ordinary rows.
  expect((await page.request.put("/api/account/home-prefs", { headers, data: { welcomeClosed: true } })).ok()).toBe(true);
  await page.goto("/account/welcome");

  const home = page.locator("[data-personal-home-body]:visible");
  // A new account's First steps asks for a church, so the separate row waits; with the card hidden it is back.
  await expect(page.locator('[data-first-step="church"]:visible')).toBeVisible();
  await expect(home.locator("[data-home-church]")).toHaveCount(0);
  expect((await page.request.put("/api/account/first-steps", { headers, data: { hidden: true } })).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toHaveCount(1);
  await expect(page.locator("[data-home-header]")).toContainText("Paul");
  await expect(home.locator("[data-home-church] a")).toHaveText("Find a church");
  await expect(home.locator('[data-home-group="favorites"]')).toBeVisible();
  await expect(home.locator("[data-home-serving]")).toHaveCount(0);

  // The sidebar reaches what the phone's app grid reaches, by name (its tooltip); no Serving for a person with no shift.
  const rail = page.locator('[data-slot="sidebar"]:visible');
  for (const [name, href] of [["Home", "/account/welcome"], ["Discover", "/discover"], ["Bible", "/bible"], ["Library", "/account/library"], ["Notes", "/account/notes"], ["Calendar", "/account/calendar"],
    ["Directory", "/account/churches"], ["Profile", "/account/profile"]] as const)
    await expect(rail.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  await expect(rail.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Serving", exact: true })).toHaveCount(0);
  for (const name of ["Learning", "Saved", "Events", "Settings"]) await expect(rail.getByRole("link", { name, exact: true }), `${name} left the rail`).toHaveCount(0);
  await expect(rail.locator("[data-rail-sign-out]")).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Continue to free resources" })).toHaveCount(0);
  // Without a shift the verse takes the full width and the church row sits under it; with one the two rows stack beside the verse.
  const verseBox = (await home.locator("[data-home-verse]").boundingBox())!, row = (await home.locator("[data-home-church]").boundingBox())!;
  expect(row.y).toBeGreaterThan(verseBox.y + verseBox.height);
  expect(Math.abs(row.width - verseBox.width)).toBeLessThanOrEqual(2);
  // The bell and Customize Home are one size.
  const bellBox = (await page.locator("[data-home-header-bell]").boundingBox())!, customizeBox = (await page.locator("[data-home-customize-button]").boundingBox())!;
  expect([bellBox.width, bellBox.height]).toEqual([customizeBox.width, customizeBox.height]);
  await expect(home.getByRole("link", { name: "Discover courses" })).toHaveAttribute("href", "/discover?type=course");
  await expect(home.getByRole("link", { name: "Find a community" })).toHaveAttribute("href", "/discover?type=community");
  await audit(page, "desktop-home-empty");

  // Customize Home works at this width too.
  // Greeting first, then Customize beside the bell; nothing left over at the foot; sign out sits under the profile.
  // The words one, beside the bell (the other is the Favorites group's +).
  await page.locator("[data-home-customize-button]").click();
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
  // And three each of courses, communities, events and saved items, all made up.
  const stamp = randomUUID().slice(0, 8), catalog = `/api/workspaces/${tenant}/catalog`, communities = `/api/workspaces/${tenant}/communities`;
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Start here" }] }] };
  const db = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await db.connect();
  try {
    for (const [index, name] of ["Young Adults", "Discipleship Group", "Prayer Circle"].entries()) {
      const community = (await (await page.request.post(communities, { headers, data: { name, slug: `home-${index}-${stamp}` } })).json()) as { id: string; version: number };
      const settings = (await (await page.request.patch(`${communities}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json()) as { version: number };
      expect((await page.request.post(`${communities}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
      expect((await page.request.post(`/api/communities/home-${index}-${stamp}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
      const eventId = randomUUID(), starts = Date.now() + (index + 2) * 86_400_000;
      expect((await page.request.put(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { version: 0, title: ["Sunday gathering", "Midweek study", "Serve day"][index], description: "", timeZone: "UTC", capacity: null, reminderMinutes: null,
        joinUrl: "https://meet.example.test/sunday", startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);
      await db.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]);
      expect((await page.request.patch(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    }
  } finally { await db.end(); }
  for (const [index, title] of ["Walking with God", "Learning to pray", "Reading the Gospels"].entries()) {
    const slug = `walk-${index}-${stamp}`;
    const course = (await (await page.request.post(catalog, { headers, data: { kind: "course", slug, title, visibility: "unlisted", sections: [{ title: "Week one", lessons: [{ title: "Prayer", body, published: true }] }] } })).json()) as { id: string; version: number };
    expect((await page.request.put(`${catalog}/${course.id}/state`, { headers, data: { version: course.version, state: "published" } })).ok()).toBe(true);
    expect((await page.request.post(`/api/catalog/${slug}/enrolment`, { headers })).ok()).toBe(true);
  }
  for (const title of ["Peace for family", "Wisdom for work", "Healing for a friend"]) {
    const note = (await (await page.request.post("/api/account/notes", { headers, data: { action: "note", title, body: "" } })).json()) as { id: string };
    expect((await page.request.post("/api/account/pins", { headers, data: { itemType: "note", itemId: note.id } })).ok()).toBe(true);
  }
  await page.goto("/account/welcome");
  await expect(home.locator("[data-home-serving] a")).toContainText("Welcome team");
  await expect(home.locator('[data-home-group="myCommunities"] li:visible')).toHaveCount(3);
  await expect(home.locator("[data-home-continue]:visible")).toHaveCount(3);
  await expect(home.locator('[data-home-group="upcomingEvents"] li:visible')).toHaveCount(3);
  await expect(home.locator('[data-home-group="recentlySaved"] li:visible')).toHaveCount(3);
  await expect(home.locator("[data-home-see-all]:visible")).toHaveCount(4);
  // Compact course rows: the two cards of that row end at about the same height.
  const learning = (await home.locator('[data-home-group="continueLearning"] ul, [data-home-group="continueLearning"] [data-home-see-all]').last().boundingBox())!,
    mine = (await home.locator('[data-home-group="myCommunities"] [data-home-see-all]').boundingBox())!;
  expect(Math.abs(learning.y - mine.y)).toBeLessThanOrEqual(24);
  const verse = (await home.locator("[data-home-verse]").boundingBox())!, side = (await home.locator('[data-home-side="stacked"]').boundingBox())!;
  expect(side.x).toBeGreaterThan(verse.x + verse.width);
  // Desktop grid items align to start (56.6) so the verse card stays compact instead of stretching to match the side stack.
  expect(Math.abs(verse.y - side.y)).toBeLessThanOrEqual(2);
  expect(verse.height).toBeLessThanOrEqual(side.height + 2);
  // On the phone the counts stay as they were: two saved rows, two events, one course.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(home.locator('[data-home-group="recentlySaved"] li:visible')).toHaveCount(2);
  await expect(home.locator('[data-home-group="upcomingEvents"] li:visible')).toHaveCount(2);
  await expect(home.locator("[data-home-continue]:visible")).toHaveCount(1);
  await expect(home.locator("[data-home-see-all]:visible")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await audit(page, "desktop-home-filled");
  await rail.getByRole("link", { name: "Serving", exact: true }).click();
  await expect(page).toHaveURL(/\/account\/serving$/);
  await expect(rail.getByRole("link", { name: "Serving", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Library", exact: true })).not.toHaveAttribute("aria-current", "page");
});
