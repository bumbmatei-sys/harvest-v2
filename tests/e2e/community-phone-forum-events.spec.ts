import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Community phone screens from the founder's mockup, stage 4: the Forum (Write, chips, post cards, the post page with its comments) and Events (Upcoming, Going, event cards, the event sheet and RSVP), at 390px in light and dark. Synthetic data only; screenshots go to CP_SHOTS.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const dir = process.env.CP_SHOTS ?? "test-results/cp-shots";
const headers = { origin };
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function person(page: Page, name: string) {
  await signIn(page, `cpp-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("community phone screens, stage 4: Forum and Events", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `cpf-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  const categories = (await (await page.request.get(`${api}/communities/${community.id}/categories`)).json()) as { id: string }[];
  const post = async (title: string, text: string) => (await (await page.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId: categories[0].id, title, body: doc(text), videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).json()) as { id: string };
  const first = await post("Growing together in faith", "Welcome. What brought you here?");
  await post("Prayer for the week", "Share what you would like us to pray for.");
  const hour = 3_600_000, day = 24 * hour, now = Date.now();
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    for (const [index, [title, location, capacity]] of ([["Sunday community gathering", "Community hall, Cluj-Napoca", 40], ["Christmas prayer evening", "Online", null]] as const).entries()) {
      const id = randomUUID(), start = now + (3 + index * 3) * day;
      expect((await page.request.put(`${api}/events/${id}`, { headers, data: { version: 0, title, description: "An hour to connect and share encouragement.", location, timeZone: "UTC", capacity, reminderMinutes: null, joinUrl: null,
        startsAt: new Date(start).toISOString(), endsAt: new Date(start + hour).toISOString() } })).ok()).toBe(true);
      await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, id, community.id]);
      expect((await page.request.patch(`${api}/events/${id}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    }
  } finally { await admin.end(); }

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    const ruth = await context.newPage();
    ruth.on("pageerror", (error) => errors.push(error.message));
    await person(ruth, "Ruth Lane");
    expect((await ruth.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);

    // Forum: title, Write, category chips and post cards.
    await ruth.goto(`/communities/${slug}/forum`);
    const forum = ruth.locator("[data-forum-phone]");
    await expect(forum.getByRole("heading", { level: 1, name: "Forum" })).toBeVisible();
    await expect(forum.getByText("Stories, questions and encouragement.")).toBeVisible();
    await expect(forum.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
    await expect(forum.locator("[data-phone-post]")).toHaveCount(2);
    await expect(forum.getByRole("button", { name: "Write" })).toBeVisible();
    await audit(ruth, "forum");
    // Write opens the existing composer window.
    await forum.getByRole("button", { name: "Write" }).click();
    await expect(ruth.getByRole("dialog")).toBeVisible();
    await ruth.keyboard.press("Escape");
    await expect(ruth.getByRole("dialog")).toBeHidden();
    // The post page: Discussion header, the post and its comments.
    await forum.getByRole("link", { name: /Open post: Growing together in faith/ }).first().click();
    await ruth.waitForURL(`**/posts/${first.id}`);
    await expect(ruth.getByRole("heading", { level: 2, name: "Discussion" })).toBeVisible();
    await expect(ruth.getByRole("heading", { name: "Comments · 0" })).toBeVisible();
    await ruth.getByRole("textbox", { name: "Write a comment" }).fill("Thank you for sharing.");
    await ruth.getByRole("button", { name: "Send comment" }).click();
    await expect(ruth.getByRole("heading", { name: "Comments · 1" })).toBeVisible();
    await expect(ruth.locator("[data-post-phone]").getByText("Thank you for sharing.")).toBeVisible();
    await expect(ruth.locator("[data-post-phone]").getByRole("button", { name: /1 comment$/ })).toBeVisible();
    await audit(ruth, "post");
    // One Back on the screen, and it goes up to the forum.
    const backs = ruth.getByRole("link", { name: /^Back/ }).filter({ visible: true });
    await expect(backs).toHaveCount(1);
    await expect(backs).toHaveAttribute("href", `/communities/${slug}/forum`);
    for (const width of [360, 390, 430]) for (const colorScheme of ["light", "dark"] as const) {
      await ruth.setViewportSize({ width, height: 844 });
      await ruth.emulateMedia({ colorScheme });
      await ruth.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/post-one-back-${width}-${colorScheme}.png`, animations: "disabled" });
    }
    await ruth.setViewportSize({ width: 390, height: 844 });
    await ruth.emulateMedia({ colorScheme: "light" });
    // Back goes back in history when the forum is underneath (the list keeps its place); a direct link goes to the forum.
    const at = () => ruth.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);
    const onPost = await at();
    await backs.click();
    await ruth.waitForURL(`**/${slug}/forum`);
    expect(await at()).toBe(onPost - 1);
    await ruth.goto(`/communities/${slug}/posts/${first.id}`);
    await backs.click();
    await ruth.waitForURL(`**/${slug}/forum`);
    // From the search: Back returns to the page the search was opened on, with the search and its words open again.
    await ruth.goto(`/communities/${slug}/home`);
    const header = ruth.locator("[data-community-phone-header]");
    await header.getByRole("button", { name: "Search", exact: true }).click();
    await ruth.getByRole("dialog").getByRole("searchbox").fill("Growing");
    await ruth.getByRole("dialog").getByRole("button", { name: /Growing together in faith/ }).click();
    await ruth.waitForURL(`**/posts/${first.id}`);
    await backs.click();
    await ruth.waitForURL(`**/${slug}/home`);
    await expect(ruth.getByRole("dialog").getByRole("searchbox")).toHaveValue("Growing");
    await expect(ruth.getByRole("dialog").getByRole("button", { name: /Growing together in faith/ })).toBeVisible();
    await ruth.keyboard.press("Escape");
    await expect(ruth.getByRole("dialog")).toBeHidden();
    // Leaving the post another way forgets the search: the same post opened later goes up to the forum.
    await header.getByRole("button", { name: "Search", exact: true }).click();
    await ruth.getByRole("dialog").getByRole("searchbox").fill("Growing");
    await ruth.getByRole("dialog").getByRole("button", { name: /Growing together in faith/ }).click();
    await ruth.waitForURL(`**/posts/${first.id}`);
    await ruth.goBack();
    await ruth.waitForURL(`**/${slug}/home`);
    await expect(ruth.getByRole("dialog")).toBeHidden();
    await ruth.goForward();
    await ruth.waitForURL(`**/posts/${first.id}`);
    await expect(backs).toHaveAttribute("aria-label", "Back to forum");
    // The forum sort and the events views are in the community menu, not on the screens.
    await ruth.goto(`/communities/${slug}/forum`);
    await expect(ruth.locator("[data-forum-phone]").getByRole("button", { name: /^Sort posts/ })).toHaveCount(0);
    await ruth.locator("[data-community-phone-header]").getByRole("button", { name: "Community menu", exact: true }).click();
    await expect(ruth.getByRole("dialog").getByRole("button", { name: /^Sort: Best this week/ })).toBeVisible();
    await ruth.keyboard.press("Escape");

    // Events: the heading, chips, cards, the sheet and RSVP.
    await ruth.goto(`/communities/${slug}/events`);
    const events = ruth.locator("main, body").first();
    await expect(events.getByRole("heading", { level: 1, name: "Events" })).toBeVisible();
    await expect(events.getByRole("button", { name: "Upcoming", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(events.locator("[data-phone-event]")).toHaveCount(2);
    const card = events.locator("[data-phone-event]").filter({ hasText: "Sunday community gathering" });
    await expect(card).toContainText("Community hall, Cluj-Napoca");
    await expect(card).toContainText("0 going · 40 places");
    await audit(ruth, "events");
    await card.getByRole("button", { name: "RSVP", exact: true }).click();
    await expect(card.getByRole("button", { name: "Going", exact: true })).toBeVisible();
    await expect(card).toContainText("1 going · 40 places");
    await events.getByRole("button", { name: /Going · 1/ }).click();
    await expect(events.locator("[data-phone-event]")).toHaveCount(1);
    await events.getByRole("button", { name: "Upcoming", exact: true }).click();
    await card.getByRole("button", { name: "View details" }).click();
    const sheet = ruth.getByRole("dialog", { name: "Event details" });
    await expect(sheet).toContainText("About this gathering");
    await audit(ruth, "event-sheet");
    await sheet.getByRole("button", { name: "Going", exact: true }).click();
    await expect(sheet.getByRole("button", { name: "RSVP", exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});
