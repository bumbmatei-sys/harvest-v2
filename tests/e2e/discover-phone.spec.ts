import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { publishHost } from "./helpers/public-events";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Phone Discover (missing-screens reference, Personal → Discover): grouped Courses, Communities and Events under search, ••• and chips.
// Made-up data only; verification and review are ops steps on the privileged connection. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };
const day = 86_400_000;

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "main", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.screenshot({ path: `${dir}/${name}-bottom-390-${mode}.png` });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Discover on a phone: every section with real rows, chips, ••• and search", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  const admin = await discoverAdmin(), suffix = randomUUID().slice(0, 6);
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    // Two verified churches, each with its own owner; the first also has communities, courses, an event and an open shift.
    const owners: { page: Page; tenant: string; name: string }[] = [];
    for (const [name, city, times] of [["Grace Church", "Orlando", "Sunday 10:00"], ["Hope Fellowship", "Winter Park", "Sunday 11:00"]] as const) {
      const owner = await (await browser.newContext({ baseURL: origin, reducedMotion: "reduce" })).newPage();
      await signIn(owner, `disc-owner-${randomUUID()}@example.invalid`);
      expect((await owner.request.put("/api/account/profile", { headers, data: { name: "Ruth Lane", locale: null, cityRegion: null } })).ok()).toBe(true);
      const label = `${name} ${suffix}`;
      const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: label, audience: "church" } })).json()).tenantId as string;
      const profile = await owner.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: label, visibility: "public" } },
        locations: [{ name: "Main", address1: "1 Example Road", city, region: "Florida", country: "GB", serviceTimes: [times], primary: true, visibility: "public" }] } });
      expect(profile.ok(), await profile.text()).toBe(true);
      expect((await owner.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      owners.push({ page: owner, tenant, name: label });
    }
    const [{ page: owner, tenant }] = owners;
    const communities: { id: string; slug: string }[] = [];
    for (const name of ["Young Adults", "Discipleship Group"]) {
      const slug = `disc-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}/communities`;
      const made = await (await owner.request.post(api, { headers, data: { name: `${name} ${suffix}`, slug } })).json() as { id: string; version: number };
      const settings = await (await owner.request.patch(`${api}/${made.id}`, { headers, data: { version: made.version, visibility: "listed", allowOpen: true, discoverOptIn: true, tagline: "Weekly study and prayer" } })).json();
      expect((await owner.request.post(`${api}/${made.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
      await admin.decide("community", made.id, "approve");
      communities.push({ id: made.id, slug });
    }
    for (const title of ["Reading the Gospels", "Learning to pray", "Walking with Jesus"]) {
      const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: title }] }] };
      const course = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", slug: `disc-${randomUUID().slice(0, 8)}`, title: `${title} ${suffix}`, summary: "Short lessons.", visibility: "listed",
        sections: [{ title: "Week one", lessons: [{ title: "Start", body, published: true }] }] } })).json() as { id: string; version: number };
      expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${course.id}/state`, { headers, data: { version: course.version, state: "published" } })).ok()).toBe(true);
      const listings = await (await owner.request.get(`/api/workspaces/${tenant}/discover/listings`)).json() as { items: { id: string; version: number }[] };
      expect((await owner.request.patch(`/api/workspaces/${tenant}/discover/listings/course/${course.id}`, { headers, data: { version: listings.items.find((item) => item.id === course.id)?.version ?? 0, optIn: true, category: "discipleship", language: "en" } })).ok()).toBe(true);
      await admin.decide("course", course.id, "approve");
    }
    const eventId = randomUUID(), starts = Date.now() + 3 * day;
    expect((await owner.request.put(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null,
      joinUrl: "https://meet.example.test/sunday", startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);
    const db = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await db.connect();
    try { await db.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, communities[0].id]); } finally { await db.end(); }
    expect((await owner.request.patch(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    // Discover shows it because its public page is listed, on a published ministry page.
    await publishHost(admin, owner, tenant, `disc-${suffix}`, `Grace Church ${suffix}`);
    expect((await owner.request.put(`/api/workspaces/${tenant}/events/${eventId}/public-page`, { headers, data: { listed: true, online: false, showLocation: true } })).ok()).toBe(true);
    const volunteers = `/api/workspaces/${tenant}/volunteers`;
    const roleId = (await (await owner.request.post(volunteers, { headers, data: { action: "role", name: "Welcome team" } })).json()).id as string;
    expect((await owner.request.post(volunteers, { headers, data: { action: "slot", roleId, title: "Sunday welcome", needed: 3, open: true, startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);

    // The person: a member of the first church who joined a community.
    const email = `disc-member-${randomUUID()}@example.invalid`;
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, email);
    expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
    // This spec reads the "Find a church" row, which waits while a new account's First steps asks for a church (desktop-home.spec.ts covers both).
    expect((await page.request.put("/api/account/first-steps", { headers, data: { hidden: true } })).ok()).toBe(true);
    expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "member" } })).status()).toBe(200);
    expect((await page.request.post(`/api/communities/${communities[0].slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);

    await page.goto("/discover");
    const discover = page.locator("[data-discover-phone]:visible"), chips = discover.getByRole("navigation", { name: "Type" });
    await expect(page.locator("[data-phone-header-row] [data-phone-destination]")).toHaveText("Discover");
    // The title menu lists the chips' order, with no second way to All.
    await page.locator("[data-phone-header-row] [data-phone-destination]").click();
    const menu = page.getByRole("dialog");
    await expect(menu).toBeVisible();
    const rowsOf = (await menu.getByRole("link").allInnerTexts()).map((text) => text.trim()).filter(Boolean);
    expect(rowsOf).toEqual(["All", "Courses", "Communities", "Products", "Events"]);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(chips.getByRole("link")).toHaveText(["All", "Courses", "Communities", "Products", "Events"]);
    const eventCards = discover.locator('[data-discover-row="events"]').filter({ hasText: "Sunday gathering" });
    for (const id of ["course", "community"]) await expect(discover.locator(`[data-discover-row="${id}"]`).first()).toBeVisible();
    // Events of every ministry share the two places on All, so this one is found by searching for it below.
    const anyEvent = discover.locator('[data-discover-row="events"]').first();
    await expect(anyEvent).toBeVisible();
    // No church, serving or minister is part of Discover, and none of it is sent to the phone (the second church has no listings of its own).
    const sent = await (await page.request.get("/discover")).text();
    for (const secret of [owners[1].name, "Welcome team", "Sunday welcome", "/account/serving"]) expect(sent, secret).not.toContain(secret);
    await expect(discover.locator('a[href^="/account/churches"]')).toHaveCount(0);
    // The chips are the list screens' small ones, so all five fit at 390.
    expect((await chips.getByRole("link", { name: "Courses" }).boundingBox())!.height).toBeLessThanOrEqual(33);
    await expect(chips.getByRole("link", { name: "Events" })).toBeInViewport({ ratio: 1 });
    // A group with more than it shows has its "View all"; tiles start at the headings' edge and every row ends at the same one.
    await expect(discover.getByRole("link", { name: "View all courses" })).toBeVisible();
    const edges = await discover.evaluate((root) => {
      const x = (selector: string, side: "left" | "right") => Math.round(root.querySelector(selector)!.getBoundingClientRect()[side]);
      return { heading: x('[data-home-group="discover-course"] h2 button', "left"), tile: x('[data-discover-row="course"] [data-slot="item-media"] > *', "left") };
    });
    expect(Math.abs(edges.tile - edges.heading), JSON.stringify(edges)).toBeLessThanOrEqual(1);
    // 14 to 16px between the chips and the first group's line.
    const gap = await discover.evaluate((root) => root.querySelector("[data-home-group]")!.getBoundingClientRect().top - root.querySelector("[data-phone-slot=chips] a")!.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(13);
    expect(gap).toBeLessThanOrEqual(17);
    await audit(page, "discover-all");

    // A chip shows its group alone.
    await chips.getByRole("link", { name: "Events" }).click();
    await expect(page).toHaveURL(/type=event/);
    await discover.getByRole("searchbox", { name: "Search events" }).fill(suffix);
    await discover.getByRole("searchbox", { name: "Search events" }).press("Enter");
    await expect(eventCards).toBeVisible();
    await expect(discover.locator('[data-discover-row]:not([data-discover-row="events"])')).toHaveCount(0);
    await chips.getByRole("link", { name: "Courses" }).click();
    await expect(page).toHaveURL(/type=course/);
    // Discover is shared by every test in the run, so only this one's courses are counted.
    await expect(discover.locator('[data-discover-row="course"]').filter({ hasText: suffix })).toHaveCount(3);
    await chips.getByRole("link", { name: "All" }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(anyEvent).toBeVisible();

    // ••• keeps Filters and Saved.
    await discover.locator("[data-phone-more]").click();
    const sheet = page.getByRole("dialog", { name: "View options" });
    await expect(sheet.getByRole("button", { name: "Filter discoveries" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Show saved discoveries" })).toBeVisible();
    await page.screenshot({ path: `${dir}/discover-more-390-light.png` });
    await sheet.getByRole("button", { name: "Filter discoveries" }).click();
    await page.getByLabel("Price").selectOption("1");
    await page.getByRole("button", { name: "Show results" }).click();
    await expect(page).toHaveURL(/free=1/);
    await expect(discover.locator("[data-discover-events]")).toHaveCount(0);
    await discover.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(page).not.toHaveURL(/free=1/);

    // Saved (or a listing filter) turned on inside Events shows the saved listings, not "No results".
    const save = discover.locator('[data-discover-row="course"] [data-discover-save]').first();
    const stored = page.waitForResponse((response) => response.url().includes("/api/discover/saves") && response.request().method() !== "GET");
    await save.click();
    expect((await stored).ok()).toBe(true);
    await discover.locator("[data-phone-more]").click();
    await page.getByRole("dialog", { name: "View options" }).getByRole("button", { name: "Show saved discoveries" }).click();
    await expect(page).toHaveURL(/saved=1/);
    await expect(discover.locator('[data-discover-row="course"]')).toHaveCount(1);
    await discover.getByRole("button", { name: "Clear", exact: true }).click();

    // Search narrows every group.
    await page.goto("/discover");
    await discover.getByRole("searchbox", { name: "Search Discover" }).fill(`Gospels ${suffix}`);
    await discover.getByRole("searchbox", { name: "Search Discover" }).press("Enter");
    await expect(page).toHaveURL(/q=Gospels/);
    await expect(discover.locator('[data-discover-row="course"]')).toHaveCount(1);
    await discover.getByRole("button", { name: "Clear search" }).click();

    // The dock's Discover is a compass, and the app Search lists no churches or serving.
    // This person has closed the one-time welcome card (welcome-card.spec.ts covers it), so Home shows its church row.
    expect((await page.request.put("/api/account/home-prefs", { headers: { origin }, data: { welcomeClosed: true } })).ok()).toBe(true);
    await page.goto("/account/welcome");
    // Home carries the way to a church, above Favorites.
    const church = page.locator("[data-home-church] a:visible");
    await expect(church).toHaveText("Find a church");
    await expect(church).toHaveAttribute("href", "/account/churches");
    expect((await church.boundingBox())!.y).toBeLessThan((await page.locator('[data-home-group="favorites"]:visible').boundingBox())!.y);
    await page.screenshot({ path: `${dir}/home-church-390-light.png` });
    await page.locator("[data-phone-search]:visible").first().click();
    const search = page.locator("[data-phone-search-menu]");
    await expect(search).toBeVisible();
    await expect(search.locator('a[href^="/account/churches"], a[href^="/account/serving"]')).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Desktop keeps the same rules: listings only in Discover, and Home offers the way to a church.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/discover");
    await expect(page.locator("[data-discover-desktop]")).toBeVisible();
    await expect(page.locator('main a[href^="/account/churches"], main a[href^="/account/serving"]')).toHaveCount(0);
    await page.screenshot({ path: `${dir}/discover-desktop-1440.png` });
    await page.goto("/account/welcome");
    await expect(page.getByRole("link", { name: "Find a church" }).filter({ visible: true })).toHaveAttribute("href", "/account/churches");
    await page.screenshot({ path: `${dir}/home-desktop-1440.png` });
    await page.setViewportSize({ width: 390, height: 844 });

    // A visitor sees the public sections only, public events among them.
    const anon = await context.newPage();
    await anon.goto("/discover");
    const open = anon.locator("[data-discover-phone]:visible");
    await expect(open.getByRole("navigation", { name: "Type" }).getByRole("link")).toHaveText(["All", "Courses", "Communities", "Products", "Events"]);
    await audit(anon, "discover-visitor");
  } finally { await context.close(); await admin.end(); }
});
