import { closePageMenu, openDockApp, openPageMenu, phonePicker } from "./helpers/unified-nav";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { webkitNoise } from "./helpers/webkit";

// Free app Events tab (founder layout reference, 18 Dec 2026): Upcoming / Going / Past across the communities the person joined, read through each
// ministry's own event list. RSVP stays on the event page. Synthetic data only.
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.FREE_EVENTS_SHOTS ?? "docs/screenshots/free-events";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const hour = 3_600_000, day = 24 * hour;

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
async function audit(page: Page, name: string) {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    for (const value of ["light", "dark"] as const) {
      await scheme(page, value);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${value}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${value} scroll`).toBe(true);
      expect(await smallTouchTargets(page, { heightOnly: true }), `${name} ${width} ${value} small targets`).toEqual([]);
      if (width === 390) await page.screenshot({ path: `${shots}/${name}-${width}-${value}.png` });
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}

test("free app Events: Upcoming, Going and Past across joined communities", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const slug = `youth-${Date.now().toString(36)}`;
  const community = (await (await owner.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  let current = (await (await owner.request.get(api)).json()) as { version: number };
  current = await (await owner.request.patch(api, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const now = Date.now(), ids: Record<string, string> = {};
  try {
    for (const [key, title, offset] of [["sunday", "Sunday gathering", 3 * day], ["prayer", "Prayer evening", 5 * day], ["old", "Harvest picnic", 7 * day]] as const) {
      const id = ids[key] = crypto.randomUUID();
      const startsAt = new Date(now + offset).toISOString(), endsAt = new Date(now + offset + hour).toISOString();
      expect((await owner.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { version: 0, title, description: "", timeZone: "UTC", capacity: null,
        reminderMinutes: null, joinUrl: "https://meet.example.test/room", startsAt, endsAt } })).ok(), title).toBe(true);
      await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, id, community.id]);
      expect((await owner.request.patch(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } })).ok(), title).toBe(true);
    }
    // A published event cannot start in the past through the API, so this one moves back in time directly.
    await admin.query("update events set starts_at = now() - interval '10 days', ends_at = now() - interval '10 days' + interval '1 hour' where tenant_id = $1 and id = $2", [tenant, ids.old]);
  } finally { await admin.end(); }

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), member = await context.newPage();
  const errors: string[] = [];
  member.on("pageerror", (error) => { if (!webkitNoise(member, error.message)) errors.push(error.message); });
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);

  // Nothing joined yet: each view is empty.
  await member.goto("/account/events");
  await expect(member.locator("[data-personal-events=upcoming]")).toContainText("No upcoming events");
  await audit(member, "events-empty");

  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = member.getByRole("dialog", { name: "Join Youth Group" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });

  // RSVP going to the Sunday gathering (the event page owns RSVP; this uses its API).
  const sunday = (await (await member.request.get(`/api/workspaces/${tenant}/events/${ids.sunday}`)).json()) as { rsvpVersion: number };
  expect((await member.request.put(`/api/workspaces/${tenant}/events/${ids.sunday}/rsvp`, { headers: { origin }, data: { state: "going", expectedVersion: sunday.rsvpVersion } })).ok()).toBe(true);

  await member.goto("/account/events");
  // The app's pages are the sheet its title opens ("Events ▾"), the open one checked.
  await openPageMenu(member);
  const pills = phonePicker(member);
  await expect(pills.getByRole("link")).toHaveText(["Upcoming", "Going", "Past"]);
  await expect(pills.getByRole("link", { name: "Upcoming" })).toHaveAttribute("aria-current", "page");
  await closePageMenu(member);
  // The reference's list: a search field, then one row per event across the joined communities (tile, title, date and time, chevron); a row opens the event sheet.
  const cards = member.locator("[data-personal-events=upcoming] [data-personal-row]");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("Sunday gathering");
  await expect(cards.nth(1)).toContainText("Prayer evening");
  const search = member.getByRole("searchbox", { name: "Search events" });
  await search.fill("prayer");
  await expect(cards).toHaveCount(1);
  await search.fill("zzzz");
  await expect(member.getByRole("status")).toContainText("Nothing matches");
  await search.fill("");
  // The sheet carries the RSVP: Sunday is already going; answer Prayer evening there.
  await cards.nth(1).click();
  await member.getByRole("dialog").getByRole("button", { name: "RSVP", exact: true }).click();
  await expect(member.getByRole("dialog").getByRole("button", { name: "Going", exact: true })).toHaveAttribute("aria-pressed", "true");
  await member.keyboard.press("Escape");
  // The sheet links to their own registration for an event they answered; "Change answer" there goes to the community page.
  await cards.first().click();
  await expect(member.getByRole("dialog").getByRole("link", { name: "Open event page" })).toHaveAttribute("href", `/account/events/${tenant}/${ids.sunday}`);
  await member.keyboard.press("Escape");
  // The answer changes elsewhere: the next tap is refused, and the one after it works without reopening the page.
  const held = (await (await member.request.get(`/api/workspaces/${tenant}/events/${ids.sunday}`)).json()) as { rsvpVersion: number };
  for (const [state, version] of [["not_going", held.rsvpVersion], ["going", held.rsvpVersion + 1]] as const)
    expect((await member.request.put(`/api/workspaces/${tenant}/events/${ids.sunday}/rsvp`, { headers: { origin }, data: { state, expectedVersion: version } })).ok()).toBe(true);
  await cards.first().click();
  const sheet = member.getByRole("dialog"), answer = sheet.getByRole("button", { name: "Going", exact: true });
  const refused = member.waitForResponse((response) => response.url().endsWith("/rsvp"));
  await answer.click();
  expect((await refused).status()).toBe(409);
  await expect(async () => {
    const accepted = member.waitForResponse((response) => response.url().endsWith("/rsvp"), { timeout: 5_000 });
    await answer.click();
    expect((await accepted).status()).toBe(200);
  }).toPass({ timeout: 30_000 });
  await expect(sheet.getByRole("button", { name: "RSVP", exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "RSVP", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Going", exact: true })).toHaveAttribute("aria-pressed", "true");
  await member.keyboard.press("Escape");
  await member.reload();
  await audit(member, "events-upcoming");

  await openPageMenu(member);
  await pills.getByRole("link", { name: "Going" }).click();
  await expect(member).toHaveURL(/\/account\/events\?view=going$/);
  await expect(member.locator("[data-personal-events=going] [data-personal-row]")).toHaveCount(2);
  await expect(member.locator("[data-personal-events=going] [data-personal-row]").first()).toContainText("Sunday gathering");
  await audit(member, "events-going");

  await member.goto("/account/events?view=past");
  await expect(member.locator("[data-personal-events=past] [data-personal-row]")).toHaveCount(1);
  await expect(member.locator("[data-personal-events=past] [data-personal-row]")).toContainText("Harvest picnic");
  await audit(member, "events-past");

  // Desktop: the same three views on the sheet, and Saved fills its width.
  for (const width of [1280, 1440]) {
    await member.setViewportSize({ width, height: 900 });
    await member.goto("/account/events");
    const desktop = member.locator("[data-personal-events-desktop]");
    await desktop.getByRole("link", { name: "Past" }).click();
    await expect(desktop).toHaveAttribute("data-personal-events-desktop", "past");
    await expect(desktop.getByText("Harvest picnic")).toBeVisible();
    for (const value of ["light", "dark"] as const) {
      await scheme(member, value);
      await settleForAxe(member);
      expect((await new AxeBuilder({ page: member }).withTags(axeTags).analyze()).violations, `events ${width} ${value}`).toEqual([]);
      expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `events ${width} ${value} scroll`).toBe(true);
      await member.screenshot({ path: `audit-shots/free-events-desktop-${width}-${value}.png` });
    }
    await scheme(member, "light");
    await member.goto("/account/saved");
    const saved = member.locator('[data-account-screen="saved"]');
    await expect(saved).toBeVisible();
    expect((await saved.boundingBox())!.width, `saved ${width} fills the sheet`).toBeGreaterThan(width - 200);
    await member.screenshot({ path: `audit-shots/saved-desktop-${width}.png` });
    await member.goto("/account/resources");
    const resources = member.locator('[data-account-screen="resources"]');
    await expect(resources).toBeVisible();
    expect((await resources.boundingBox())!.width, `resources ${width} fills the sheet`).toBeGreaterThan(width - 200);
  }
  // A tap made before the page is ready (a slow network) counts once, and only if it was the last thing tapped on this page.
  await member.setViewportSize({ width: 1440, height: 900 });
  let sent = 0;
  member.on("request", (request) => { if (request.method() === "PUT" && request.url().endsWith("/rsvp")) sent += 1; });
  // The scripts are held until the test lets them through, so every tap below is made before the page is ready.
  let release = () => {}, gate = Promise.resolve();
  await member.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue(); });
  const early = member.locator("[data-personal-events-desktop]").getByRole("group", { name: "Your response" }).first();
  const going = early.getByRole("button", { name: "Going", exact: true }), notGoing = early.getByRole("button", { name: "Not going" });
  const open = async () => { gate = new Promise<void>((done) => { release = done; }); await member.goto("/account/events", { waitUntil: "commit" }); await expect(early).toBeVisible(); };
  const settle = async () => { release(); await member.waitForLoadState("networkidle"); await member.waitForTimeout(1000); };
  await open();
  await notGoing.click();
  release();
  await expect(notGoing).toHaveAttribute("aria-pressed", "true");
  await settle();
  expect(sent).toBe(1);
  // Something else tapped afterwards: the answer is forgotten.
  await open();
  await going.click();
  await member.locator("[data-personal-events-desktop] h1").first().click();
  await settle();
  expect(sent).toBe(1);
  // Leaving before the page is ready: nothing happens.
  await open();
  await going.click();
  await member.locator("[data-personal-events-desktop]").getByRole("link", { name: "Past" }).click();
  await expect(member).toHaveURL(/view=past/);
  await settle();
  expect(sent).toBe(1);
  await member.unroute("**/_next/static/**/*.js*");

  await member.setViewportSize({ width: 390, height: 844 });
  await member.goto("/account/events?view=past");

  // Changing view inside the app keeps the screen mounted: an event the first view did not list still opens.
  await openPageMenu(member);
  await pills.getByRole("link", { name: "Upcoming" }).click();
  await expect(member).toHaveURL(/\/account\/events(\?view=upcoming)?$/);
  await member.locator("[data-personal-events=upcoming] [data-personal-row]").first().click();
  await expect(member.getByRole("dialog").getByRole("link", { name: "Open event page" })).toBeVisible();
  await member.keyboard.press("Escape");

  // Hosted communities are flat rows on phones; "Manage community" is for the host only.
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto("/account/communities?show=hosted");
  await expect(owner.locator("[data-joined-cards] a").filter({ hasText: "Youth Group" })).toHaveAttribute("href", `/communities/${slug}/home`);
  await owner.goto(`/account/communities/manage/${slug}`);
  await expect(owner).toHaveURL(/\/workspaces\/[^/]+\/communities\/[^/]+\/edit/);
  expect((await member.request.get(`/account/communities/manage/${slug}`)).status()).toBe(404);

  // The community menu offers "Manage community" by the ministry role, not the role inside the community.
  const manage = member.getByRole("button", { name: "Manage community" }), menu = member.getByRole("button", { name: "Community menu", exact: true });
  await member.goto(`/communities/${slug}/home`);
  await menu.click();
  await expect(member.getByRole("button", { name: "Members" })).toBeVisible();
  await expect(manage).toHaveCount(0);
  const roles = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await roles.connect();
  try { await roles.query("insert into workspace_members (tenant_id, user_id, role_id) select $1, user_id, 'admin' from community_memberships where community_id = $2 and role = 'member'", [tenant, community.id]); }
  finally { await roles.end(); }
  await member.reload();
  await menu.click();
  await manage.click();
  await expect(member).toHaveURL(/\/workspaces\/[^/]+\/communities\/[^/]+\/edit/);

  // The Events tab of the bottom bar opens this screen; the event opens in its community.
  await member.goto("/account/welcome");
  await openDockApp(member, "Events");
  await expect(member).toHaveURL(/\/account\/events$/);
  expect(errors).toEqual([]);
});
