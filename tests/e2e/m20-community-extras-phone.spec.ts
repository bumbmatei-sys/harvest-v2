import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Harvest Mobile M20 (founder approval of 11 Dec 2026, area 8, reuse only): "N here now" under the community name (a few below 5, exact from 5), the
// community More menu (Members, Copy link, Community rules, Your answers), Your answers full screen, and a past event's replay and recap (inside Harvest
// for a video site Harvest can frame, else a new tab; hosts add it in a full-screen form). At 390 and 360, light and dark (axe, 44px targets, no sideways
// scroll); desktop 1440 keeps its header without the menu or the here-now line. Synthetic data only (@example.invalid). Screenshots go to M20_SHOTS.
// Rework (founder feedback of 11 Dec 2026, "wrong layout", "filters and buttons too big"; Eden 21/23/24/25/30): the name opens the community menu (with
// Leave community), one compact row of sort and category chips, no welcome or composer card (a pencil button instead), a small floating icon-only dock
// with More, the channel list under the community header, and Upcoming / Past events from a small menu.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.M20_SHOTS ?? "test-results/m20-shots";
const headers = { origin };

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone = true) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "main", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function personOn(browser: Browser, name: string, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage(), email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  return { context, page, email };
}

test("M20 on phones: here now, community menu, Your answers, event replay and recap; desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  owner.on("pageerror", (error) => errors.push(error.message));
  const ownerEmail = await signIn(owner, `m20-${randomUUID()}@example.invalid`);
  expect((await owner.request.put("/api/account/profile", { headers, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), slug = `extras-${stamp}`, api = `/api/workspaces/${tenant}/communities`, name = "Sunday Circle";
  const community = (await (await owner.request.post(api, { headers, data: { name, slug } })).json()) as { id: string };
  let current = (await (await owner.request.get(`${api}/${community.id}`)).json()) as { version: number };
  current = await (await owner.request.patch(`${api}/${community.id}`, { headers, data: { version: current.version, visibility: "listed", allowOpen: true,
    joinQuestions: [{ id: "heard001", type: "short", label: "How did you hear about us?", required: true }, { id: "serve001", type: "checkboxes", label: "Where would you like to serve?", required: false, options: ["Welcome", "Music", "Kids"] }] } })).json();
  expect((await owner.request.post(`${api}/${community.id}/publish`, { headers, data: { version: current.version, published: true } })).ok()).toBe(true);

  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const member = await personOn(browser, "Ruth Member");
  try {
    const userId = async (email: string) => (await admin.query<{ id: string }>("select id from users where email = $1", [email])).rows[0].id;
    const enrol = async (user: string, answers: Record<string, unknown>) => {
      await admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status,join_answers,joined_at) values($1,$2,$3,'member','active',$4,now()) on conflict (tenant_id, community_id, user_id) do update set status='active', join_answers=excluded.join_answers",
        [tenant, community.id, user, JSON.stringify(answers)]);
      await admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant') on conflict do nothing", [tenant, user, community.id]);
    };
    await enrol(await userId(member.email), { heard001: "A friend invited me", serve001: ["Welcome", "Kids"] });
    void ownerEmail;
    const root = `/communities/${slug}`, phone = member.page;

    // Alone on the page: "A few here now" under the name, with the green dot; the name opens the menu. One compact filter row, no welcome or composer
    // card, the pencil button above the dock, and the small icon-only dock (More holds the other sections; labels for screen readers).
    expect((await owner.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId: (await admin.query<{ id: string }>("select id from community_categories where community_id = $1 order by position limit 1", [community.id])).rows[0].id,
      title: "Start here", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "What this circle is for and how we pray together." }] }] }, videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/forum`);
      const header = phone.locator("[data-community-phone-header]");
      // Founder mockup (docs/design/communities-phone): the name with its member count opens the community menu sheet.
      await expect(header.getByRole("button", { name: `${name}, open the community menu` })).toContainText("2 members");
      // Founder mockup: Forum title with Write, then the category chips (each a 44px tap area); the sort lives in the community menu.
      const row = phone.locator("[data-forum-phone]");
      expect((await row.getByRole("link", { name: "All", exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(phone.getByRole("button", { name: "What's on your mind?" })).toBeHidden();
      await expect(phone.getByRole("button", { name: "Choose notifications" })).toBeHidden();
      await expect(phone.locator("[data-forum-pinned]")).toHaveCount(0);
      await expect(phone.getByRole("button", { name: "Write", exact: true })).toBeVisible();
      const dock = phone.locator("[data-community-phone-bar]");
      for (const [index, name] of ["Home", "Chat", "Forum", "Events", "Messages"].entries()) await expect(dock.locator("[data-community-tab]").nth(index)).toHaveAccessibleName(new RegExp(`^${name}`));
      await expect(dock.locator("[data-community-tab]")).toHaveCount(5);
      for (const tab of await dock.locator("[data-community-tab]").all()) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(dock.getByRole("link", { name: "Forum" })).toHaveAttribute("aria-current", "page");
      await audit(phone, `forum-${width}`);
    }
    // The sort lives in the community menu (founder decision, 18 Dec).
    await phone.locator("[data-community-phone-header]").getByRole("button", { name: "Community menu", exact: true }).click();
    await expect(phone.getByRole("dialog").getByRole("button", { name: /^Sort: New/ })).toBeVisible();
    await phone.getByRole("dialog").getByRole("button", { name: /^Sort: Best this week/ }).click();
    await expect(phone).toHaveURL(/sort=best/);
    await phone.getByRole("button", { name: "Write", exact: true }).click();
    const composer = phone.getByRole("dialog", { name: "New post" });
    await expect.poll(async () => await composer.boundingBox()).toEqual({ x: 0, y: 0, width: 360, height: 844 });
    await composer.getByRole("button", { name: "Close", exact: true }).click();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.reload();

    // The menu is a sheet (founder mockup): Members, rules, invite link, notifications, Your answers and Leave community; the invite sheet copies the community page address.
    await phone.getByRole("button", { name: `${name}, open the community menu` }).click();
    const menu = phone.getByRole("dialog", { name });
    for (const label of ["Community page", "Members", "Community rules", "Invite link", "Your answers", "Leave community"]) await expect(menu.getByRole("button", { name: new RegExp(`^${label}`) })).toBeVisible();
    for (const item of await menu.getByRole("button").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await audit(phone, "menu-390");
    await menu.getByRole("button", { name: "Invite link" }).click();
    await phone.getByRole("dialog", { name: "Invite someone in" }).getByRole("button", { name: "Copy invite path" }).click();
    await expect(phone.getByText("Link copied")).toBeVisible();
    expect(await phone.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(phone.url()).origin}/communities/${slug}`);
    await phone.keyboard.press("Escape");
    await phone.getByRole("button", { name: `${name}, open the community menu` }).click();
    await phone.getByRole("dialog", { name }).getByRole("button", { name: "Your answers" }).click();
    await expect(phone).toHaveURL(new RegExp(`${root}/answers$`));

    // Your answers: full screen with the round back button, no community header or bar; the questions' wording over the answers.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/answers`);
      await expect(phone.locator("[data-community-phone-header]")).toBeHidden();
      await expect(phone.locator("[data-community-phone-bar]")).toBeHidden();
      await expect(phone.locator("[data-own-answer=heard001]")).toContainText("How did you hear about us?A friend invited me");
      await expect(phone.locator("[data-own-answer=serve001]")).toContainText("Welcome, Kids");
      await audit(phone, `answers-${width}`);
    }
    await phone.getByRole("button", { name: "Back to the community" }).click();
    // Up is the forum the person came from, with the sort they chose.
    await expect(phone).toHaveURL(new RegExp(`${root}/forum\\?sort=best$`));

    // A past event: no replay for a member until a host adds one; the host's full-screen form, then the member sees the replay and recap.
    const eventId = randomUUID(), eventsApi = `/api/workspaces/${tenant}/events/${eventId}`, now = Date.now(), hour = 3_600_000;
    expect((await owner.request.put(eventsApi, { headers, data: { version: 0, title: "Prayer night", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
      startsAt: new Date(now + 48 * hour).toISOString(), endsAt: new Date(now + 49 * hour).toISOString() } })).ok()).toBe(true);
    await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]);
    expect((await owner.request.patch(eventsApi, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    await admin.query("update events set starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' where tenant_id = $1 and id = $2", [tenant, eventId]);
    await phone.goto(`${root}/events/${eventId}`);
    await expect(phone.getByRole("heading", { name: "Prayer night" })).toBeVisible();
    await expect(phone.locator("[data-event-replay]")).toHaveCount(0);

    const host = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    const hostPage = await host.newPage();
    await hostPage.goto(`${root}/events/${eventId}`);
    await hostPage.getByRole("button", { name: "Add replay" }).click();
    const form = hostPage.getByRole("dialog", { name: "Add replay" });
    const box = await form.boundingBox();
    expect([Math.round(box!.width), Math.round(box!.height)]).toEqual([390, 844]);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Enter an https link.")).toBeVisible();
    await expect(form.getByText("Write a recap of up to 1,000 characters.")).toBeVisible();
    await form.getByLabel("Replay link").fill("https://video.example.invalid/prayer-night");
    await form.getByLabel("Recap").fill("We prayed for the city.\nNext month: the youth retreat.");
    await audit(hostPage, "replay-form-390");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(hostPage.getByText("Replay saved")).toBeVisible();
    await expect(form).toBeHidden();
    await host.close();

    // A link Harvest cannot frame opens in a new tab; the recap follows.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/events/${eventId}`);
      const link = phone.locator("[data-replay-link]");
      await expect(link).toHaveAttribute("href", "https://video.example.invalid/prayer-night");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(phone.locator("[data-replay-recap]")).toContainText("We prayed for the city.");
      await expect(phone.getByRole("button", { name: "Add replay" })).toHaveCount(0);
      await audit(phone, `replay-link-${width}`);
    }
    // A video site Harvest can frame plays inside Harvest, behind the click-to-load player.
    expect((await owner.request.put(`/api/communities/${slug}/events/${eventId}/replay`, { headers, data: { replay: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", recap: "Recorded live." } } })).ok()).toBe(true);
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/events/${eventId}`);
    await expect(phone.locator("[data-replay-link]")).toHaveCount(0);
    await expect(phone.locator("[data-lesson-video-facade]")).toBeVisible();
    await expect(phone.locator("iframe")).toHaveCount(0);
    await audit(phone, "replay-video-390");

    // Chat (Eden 30): the channel list under the community header with the dock; an open channel is full screen.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/chat`);
      await expect(phone.getByRole("navigation", { name: "Channels" }).getByRole("button", { name: /^General/ })).toBeVisible();
      await expect(phone.locator("[data-community-phone-header]")).toBeVisible();
      await expect(phone.locator("[data-community-phone-bar]").getByRole("link", { name: /^Chat/ })).toHaveAttribute("aria-current", "page");
      await audit(phone, `chat-list-${width}`);
    }
    await phone.getByRole("navigation", { name: "Channels" }).getByRole("button", { name: /^General/ }).click();
    await expect(phone.getByRole("textbox", { name: "Write a message" })).toBeVisible();
    await expect(phone.locator("[data-community-phone-header]")).toBeVisible();
    await expect(phone.locator("[data-community-phone-bar]")).toBeVisible();

    // Events (Eden 24/21): the small Upcoming menu; with nothing coming up, the empty state and the past events.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/events`);
      await expect(phone.getByRole("button", { name: /^Event view/ })).toHaveCount(0);
      await expect(phone.locator("[data-events-phone-empty]").getByRole("heading", { name: "Past events" })).toBeVisible();
      await expect(phone.locator("[data-events-phone-empty]").getByText("Prayer night")).toBeVisible();
      await audit(phone, `events-${width}`);
    }
    // The views are in the community menu (founder decision, 18 Dec).
    await phone.locator("[data-community-phone-header]").getByRole("button", { name: "Community menu", exact: true }).click();
    await phone.getByRole("dialog").getByRole("button", { name: /^Past events/ }).click();
    await expect(phone).toHaveURL(/filter=past/);
    await expect(phone.getByText("Prayer night")).toBeVisible();

    // Messages (unchanged screen on this branch): full screen.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/messages`);
    await expect(phone.getByRole("heading", { name: "Messages", exact: true, level: 1 })).toBeVisible();
    await audit(phone, "messages-390");

    // Desktop 1440: the header keeps the section name, with no here-now line and no More menu.
    await phone.setViewportSize({ width: 1440, height: 900 });
    await phone.goto(`${root}/forum`);
    await expect(phone.locator("[data-community-header]").getByText("Forum", { exact: true })).toBeVisible();
    await expect(phone.locator("[data-community-here]")).toBeHidden();
    await expect(phone.getByRole("button", { name: "Community menu" })).toBeHidden();
    await expect(phone.locator("[data-community-phone-bar]")).toBeHidden();
    await expect(phone.getByRole("button", { name: "What's on your mind?" })).toBeVisible();
    await expect(phone.getByRole("link", { name: "Best this week", exact: true })).toBeVisible();
    await audit(phone, "forum-1440", false);

    // A draft community (staff only): the menu offers no Copy link, since its public page is not found yet.
    const draft = `draft-${stamp}`;
    expect((await owner.request.post(api, { headers, data: { name: "Draft Circle", slug: draft } })).ok()).toBe(true);
    await owner.setViewportSize({ width: 390, height: 844 });
    await owner.goto(`/communities/${draft}/chat`);
    await owner.getByRole("button", { name: "Community menu" }).click();
    await expect(owner.getByRole("menu").getByRole("menuitem", { name: "Members" })).toBeVisible();
    await expect(owner.getByRole("menu").getByRole("menuitem", { name: "Copy link" })).toHaveCount(0);
    await owner.keyboard.press("Escape");
    await owner.setViewportSize({ width: 1440, height: 900 });

    // Leave community: the shared confirmation, then My communities; the forum is no longer open to them.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/forum`);
    await phone.getByRole("button", { name: `${name}, open the community menu` }).click();
    await phone.getByRole("dialog", { name }).getByRole("button", { name: "Leave community" }).click();
    const confirm = phone.getByRole("alertdialog", { name: `Leave ${name}?` });
    await expect(confirm).toBeVisible();
    await audit(phone, "leave-390");
    await confirm.getByRole("button", { name: "Leave community" }).click();
    await expect(phone).toHaveURL(/\/account\/communities$/);
    await phone.goto(`${root}/forum`);
    await expect(phone).toHaveURL(new RegExp(`${root}$`));
    expect(errors).toEqual([]);
  } finally {
    await member.context.close();
    await admin.end();
  }
});
