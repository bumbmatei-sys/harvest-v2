import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// FA-8 (founder approval 11-12 Dec 2026): the free app Home on phones in the prototype's order (communities, greeting with the bell, continue learning,
// notifications, your space as pills, coming up) and Home > Overview > Activity with category chips. Desktop keeps the welcome page. Synthetic data only.
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.FA8_SHOTS ?? "docs/screenshots/fa8-free-home";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hour = 3_600_000, day = 24 * hour;

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
/** axe, no sideways scroll and 44px controls at 390 and 360, light and dark, with a viewport screenshot at the top and at the end of the page. */
async function audit(page: Page, name: string) {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    for (const value of ["light", "dark"] as const) {
      await scheme(page, value);
      await page.evaluate(() => window.scrollTo(0, 0));
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${value}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${value} scroll`).toBe(true);
      expect(await smallTouchTargets(page, { heightOnly: true }), `${name} ${width} ${value} small targets`).toEqual([]);
      await page.screenshot({ path: `${shots}/${name}-${width}-${value}-top.png` });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/${name}-${width}-${value}-bottom.png` });
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("free app Home on phones: prototype order, greeting and bell, pills, coming up and Activity; desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await signIn(owner);
  expect((await owner.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), slug = `youth-${stamp}`, courseSlug = `walk-${stamp}`;
  const community = (await (await owner.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  let current = (await (await owner.request.get(api)).json()) as { version: number };
  current = await (await owner.request.patch(api, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const news = (await (await owner.request.post(`${api}/categories`, { headers: { origin }, data: { name: "Announcements", emoji: null, hostsOnly: true } })).json()) as { id: string };
  const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug: courseSlug, title: "Walking with God", visibility: "unlisted",
    sections: [{ title: "Week one", lessons: ["Prayer", "Scripture", "Community"].map((name) => ({ title: name, body: doc(name), published: true })) }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);
  // One upcoming event placed in the community (the placement has no API yet, as in events-c14.spec.ts).
  const eventId = crypto.randomUUID(), now = Date.now();
  expect((await owner.request.put(`/api/workspaces/${tenant}/events/${eventId}`, { headers: { origin }, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", capacity: null,
    reminderMinutes: null, joinUrl: "https://meet.example.test/sunday", startsAt: new Date(now + 3 * day).toISOString(), endsAt: new Date(now + 3 * day + hour).toISOString() } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]); } finally { await admin.end(); }
  expect((await owner.request.patch(`/api/workspaces/${tenant}/events/${eventId}`, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  member.on("console", (message) => { if (message.type() === "error") errors.push(message.text().slice(0, 160)); });
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  // This person has closed the one-time welcome card (welcome-card.spec.ts covers it), so Home shows its ordinary rows.
  expect((await member.request.put("/api/account/home-prefs", { headers: { origin }, data: { welcomeClosed: true } })).ok()).toBe(true);

  // Before anything: every block shows, empty; the bell has no dot; Home > Overview has Dashboard and Activity pills.
  await member.goto("/account/welcome");
  const home = member.locator("[data-personal-home]");
  // The unified Home body starts with the verse card (greeting and bell are the shell's, UI rework R2); the earlier Home keeps its greeting and bell.
  if (unifiedNavOn) await expect(home.locator("[data-home-verse]")).toBeVisible();
  else {
    await expect(home.locator("[data-home-greeting]")).toContainText("Good to see you, Ruth.");
    await expect(home.locator("[data-home-bell]")).toHaveAccessibleName("Notifications");
    await expect(home.locator("[data-home-bell] [data-unread-dot]")).toBeHidden();
  }
  await expect(home.locator("[data-home-empty=events]")).toContainText("Nothing coming up");
  await expect(home.locator("[data-home-empty=events]").getByRole("link", { name: "Discover events" })).toBeVisible();
  // Home has no page picker (founder's navigation reference): its other pages are reached from the grid and search.
  await member.locator("[data-phone-identity]").click();
  await expect(member.locator("[data-phone-switcher]")).toBeVisible();
  await expect(member.locator("[data-phone-page-sheet]")).toHaveCount(0);
  await member.keyboard.press("Escape");
  await audit(member, "home-empty");

  // Join, enrol, finish one lesson and keep a note; the host posts an announcement.
  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = member.getByRole("dialog", { name: "Join Youth Group" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });
  expect((await member.request.post(`/api/catalog/${courseSlug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const { lessons } = await (await member.request.get(`/api/catalog/${courseSlug}/content`)).json() as { lessons: { id: string }[] };
  expect((await member.request.put(`/api/catalog/${courseSlug}/lessons/${lessons[0].id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);
  expect((await member.request.put(`/api/catalog/${courseSlug}/lessons/${lessons[0].id}/note`, { headers: { origin }, data: { body: "Pray each morning." } })).ok()).toBe(true);
  expect((await owner.request.post(`/api/communities/${slug}/posts`, { headers: { origin }, data: { categoryId: news.id, title: "Camp registration is open", body: doc("Sign up this week"),
    videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);

  await member.goto("/account/welcome");
  // The unified menu's Home is the new body (UI rework R2, covered in r2-personal-home.spec.ts): the greeting and bell stay, the sections change.
  if (unifiedNavOn) {
    await expect(home.locator("[data-personal-home-body]").getByRole("heading", { level: 2 })).toHaveText(["Favorites", "Continue learning", "My communities", "Upcoming events", "Recently saved"]);
    await expect(home.locator("[data-home-continue]")).toContainText("Walking with God");
    await expect(home.locator('[data-home-group="myCommunities"]').getByRole("link", { name: /Youth Group/ })).toHaveAttribute("href", `/communities/${slug}/forum`);
    await expect(home.locator("[data-home-event] a")).toHaveAttribute("href", `/communities/${slug}/events/${eventId}`);
  } else {
    // The prototype's order, with the verse of the day (picked by date from the reader's own content) and no Purchases block.
    expect(await home.locator("[data-home-block]").evaluateAll((blocks) => blocks.map((block) => block.getAttribute("data-home-block"))))
      .toEqual(["greeting", "communities", "learning", "verse", "notifications", "quick", "events"]);
    await expect(home.getByRole("heading", { name: "For your day" })).toBeVisible();
    await expect(home.locator("[data-home-verse] a")).toHaveAttribute("href", /^\/bible\?v=KJV&ref=(JHN\.1|PSA\.23)&verse=\d+$/);
    await expect(home.locator("[data-home-communities] [data-home-join]")).toHaveAttribute("href", "/discover?type=community");
    await expect(home.locator("[data-home-communities] a:not([data-home-join])")).toHaveAttribute("href", `/communities/${slug}/forum`);
    // The community row's "N new" badge counts that community's unread notices (the bell's own source).
    await expect(home.locator("[data-home-communities] [data-community-new]")).toHaveText(/^\d+ new$/);
    // The bell: a dot and the unread count in its name; it opens the notifications on the page.
    await expect(home.locator("[data-home-bell]")).toHaveAccessibleName(/^Notifications, \d+ unread$/);
    await expect(home.locator("[data-home-bell] [data-unread-dot]")).toBeVisible();
    await expect(home.locator("[data-home-bell]")).toHaveAttribute("href", "/account/notifications");
    const bell = (await home.locator("[data-home-bell]").boundingBox())!;
    expect([bell.width, bell.height]).toEqual([44, 44]);
    // Continue learning: one card for the course, opening the next lesson.
    const learning = home.locator("[data-home-continue]");
    await expect(learning).toContainText("Pick up where you left off");
    await expect(learning.getByRole("link", { name: "Walking with God" })).toHaveAttribute("href", `/courses/${courseSlug}/learn?lesson=${lessons[1].id}`);
    await expect(learning.getByText("1 of 3 lessons completed")).toBeVisible();
    // No cover: the course initial on a tile tinted in the series colours, never a grey box.
    const tile = learning.locator("[data-continue-tile]");
    await expect(tile).toHaveText("W");
    await expect(tile).toHaveClass(/bg-accent-(sage|blue|violet|sand)-soft/);
    await expect(home.locator("[data-home-block=learning]").getByRole("link", { name: "See all" })).toHaveAttribute("href", "/account/learning");
    // Notifications: the announcement.
    await expect(home.locator("[data-personal-notifications] a").first()).toContainText("Youth Group");
    // Who it is from: the poster's initials, tinted (the bell's line already names them; pictures wait for server work).
    await expect(home.locator("[data-personal-notifications] a").first().locator("[data-notice-avatar]")).toHaveText("GO");
    await expect(home.locator("[data-personal-notifications] a").first()).toContainText("Grace Owner");
    // Your space: the same four actions as 44px pills, two to a row.
    const quick = home.locator("[data-personal-quick] a");
    await expect(home.getByRole("heading", { name: "Your space" })).toBeVisible();
    await expect(quick).toHaveText(["Notes", "Saved", "Learning", "Discover"]);
    const boxes = await quick.evaluateAll((links) => links.map((link) => { const box = link.getBoundingClientRect(); return { top: Math.round(box.top), height: box.height, radius: getComputedStyle(link).borderTopLeftRadius }; }));
    expect(boxes.map((box) => box.height)).toEqual([44, 44, 44, 44]);
    expect([boxes[0].top === boxes[1].top, boxes[2].top === boxes[3].top, boxes[0].top < boxes[2].top]).toEqual([true, true, true]);
    expect(parseFloat(boxes[0].radius)).toBeGreaterThanOrEqual(22);
    // Coming up: the community's next event, opening it in the community.
    const event = home.locator("[data-home-event] a");
    await expect(event).toContainText("Sunday gathering");
    await expect(event).toHaveAttribute("href", `/communities/${slug}/events/${eventId}`);
    // The calendar tile: the month on the red band over the day number (founder, 12 Dec 2026).
    const start = new Date(now + 3 * day);
    const calendar = event.locator("[data-calendar-tile]");
    await expect(calendar.locator("span").first()).toHaveText(new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(start), { ignoreCase: true });
    await expect(calendar.locator("span").first()).toHaveClass(/bg-destructive/);
    await expect(calendar.locator("span").nth(1)).toHaveText(String(start.getUTCDate()));
  }
  await audit(member, "home");

  // Activity: the note, the course progress and the membership, with All, Ministries and Communities chips.
  await member.goto("/account/activity"); // Home has no page picker: Activity is reached from the grid and Home's cards
  await expect(member).toHaveURL(/\/account\/activity$/);
  await expect(member.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();
  const chips = member.getByRole("navigation", { name: "Show" });
  await expect(chips.getByRole("link")).toHaveText(["All", "Ministries", "Communities"]);
  const rows = member.locator("[data-activity-row]");
  expect(await rows.evaluateAll((items) => items.map((item) => item.getAttribute("data-activity-row")))).toEqual(["note", "course", "community"]);
  await expect(rows.nth(0)).toContainText("Prayer");
  await expect(rows.nth(0)).toContainText("Lesson note · Walking with God");
  await expect(rows.nth(1)).toContainText("1 lesson completed");
  await expect(rows.nth(2)).toContainText("A community you belong to");
  await expect(rows.nth(2).getByRole("link")).toHaveAttribute("href", `/communities/${slug}/forum`);
  await audit(member, "activity");
  await chips.getByRole("link", { name: "Ministries" }).click();
  await expect(member).toHaveURL(/\/account\/activity\?kind=ministries$/);
  await expect(chips.getByRole("link", { name: "Ministries" })).toHaveAttribute("aria-current", "page");
  await expect(rows).toHaveCount(0);
  await chips.getByRole("link", { name: "Communities" }).click();
  await expect(member).toHaveURL(/\/account\/activity\?kind=communities$/);
  await expect(chips.getByRole("link", { name: "Communities" })).toHaveAttribute("aria-current", "page");
  expect(await member.locator("[data-activity-row]").evaluateAll((items) => items.map((item) => item.getAttribute("data-activity-row")))).toEqual(["community"]);

  // Save a post from its menu; the menu then offers to remove it.
  await member.goto(`/communities/${slug}/forum`);
  const more = () => member.locator("button:visible").and(member.getByRole("button", { name: /Camp registration is open/ })).first();
  await more().click();
  await member.getByRole("menuitem", { name: "Save", exact: true }).click();
  await expect(member.getByText("Saved", { exact: true }).first()).toBeVisible();
  await more().click();
  await expect(member.getByRole("menuitem", { name: "Remove from saved" })).toBeVisible();
  await member.screenshot({ path: `${shots}/post-saved-menu-390.png` });
  await member.keyboard.press("Escape");
  expect((await (await member.request.get("/api/account/saved-posts")).json()).items).toMatchObject([{ available: true, title: "Camp registration is open" }]);

  // Saved has a "Posts" chip; after losing access the row says so and carries none of the words.
  const savedShots = async (name: string) => {
    for (const [width, height] of [[390, 844], [1440, 900]] as const) {
      await member.setViewportSize({ width, height });
      await settleForAxe(member);
      expect((await new AxeBuilder({ page: member }).withTags(axeTags).analyze()).violations, `${name} ${width}`).toEqual([]);
      await member.screenshot({ path: `${shots}/${name}-${width}.png` });
    }
    await member.setViewportSize({ width: 390, height: 844 });
  };
  await member.goto("/account/saved");
  await member.getByRole("navigation", { name: "Saved filters" }).getByRole("button", { name: "Posts", exact: true }).click();
  const postRow = member.locator('[data-saved-row="post"]:visible');
  await expect(postRow).toContainText("Camp registration is open");
  await savedShots("saved-posts");
  const ban = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await ban.connect();
  try { await ban.query("update community_memberships set status = 'banned' where community_id = $1 and role = 'member'", [community.id]); } finally { await ban.end(); }
  await member.reload();
  await expect(postRow).toContainText("No longer available");
  await expect(member.locator("body")).not.toContainText("Camp registration is open");
  await savedShots("saved-post-unavailable");
  await postRow.click();
  await member.getByRole("dialog").getByRole("button", { name: "Remove from Saved" }).click();
  await expect(member.locator('[data-saved-row="post"]')).toHaveCount(0);

  // Desktop 1440 (founder, 22 Dec 2026): the same Home inside the member shell, with the sidebar; no page of buttons.
  await member.setViewportSize({ width: 1440, height: 1000 });
  await member.goto("/account/welcome");
  await expect(member.getByRole("heading", { name: "Home", exact: true, level: 1 })).toHaveCount(1);
  if (unifiedNavOn) {
    await expect(member.locator("[data-personal-home-body]")).toBeVisible();
    await expect(member.locator('[data-slot="sidebar"]').getByRole("link", { name: "Profile", exact: true })).toBeVisible();
  } else {
    await expect(member.getByRole("link", { name: "Manage my profile" })).toBeVisible();
    await expect(member.locator("[data-personal-home]")).toBeHidden();
  }
  await member.screenshot({ path: `${shots}/desktop-1440.png`, fullPage: true });
  expect(errors).toEqual([]);
  await context.close();
});
