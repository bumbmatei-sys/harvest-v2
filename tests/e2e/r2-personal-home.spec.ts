import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R2: the personal Home body on phones (the founder's navigation reference): the verse of the day with a real save, then collapsible Favorites,
// Continue learning, My communities (with unread), Upcoming events and Recently saved. Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the new Home body ships with the unified menu");
const dir = process.env.HOME_SHOTS ?? "audit-shots";
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hour = 3_600_000, day = 24 * hour;
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}

test("personal Home body: verse save, favorites, learning, communities with unread, events, saved; axe light and dark", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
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
  const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug: courseSlug, title: "Walking with God", summary: "Three short lessons.", visibility: "listed",
    sections: [{ title: "Week one", lessons: ["Prayer", "Scripture", "Community"].map((name) => ({ title: name, body: doc(name), published: true })) }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);
  // The course is listed in Discover (owner opt-in, then the reviewer's approval), so the member can save it.
  const listings = await (await owner.request.get(`/api/workspaces/${tenant}/discover/listings`)).json() as { items: { id: string; version: number }[] };
  expect((await owner.request.patch(`/api/workspaces/${tenant}/discover/listings/course/${created.id}`, { headers: { origin }, data: { version: listings.items.find((item) => item.id === created.id)?.version ?? 0, optIn: true, category: "service", language: "en" } })).ok()).toBe(true);
  const reviewer = await discoverAdmin();
  await reviewer.decide("course", created.id, "approve");
  await reviewer.end();
  const eventId = crypto.randomUUID(), now = Date.now();
  expect((await owner.request.put(`/api/workspaces/${tenant}/events/${eventId}`, { headers: { origin }, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", capacity: null,
    reminderMinutes: null, joinUrl: "https://meet.example.test/sunday", startsAt: new Date(now + 3 * day).toISOString(), endsAt: new Date(now + 3 * day + hour).toISOString() } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]); } finally { await admin.end(); }
  expect((await owner.request.patch(`/api/workspaces/${tenant}/events/${eventId}`, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = member.getByRole("dialog", { name: "Join Youth Group" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });
  expect((await member.request.post(`/api/catalog/${courseSlug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const { lessons } = await (await member.request.get(`/api/catalog/${courseSlug}/content`)).json() as { lessons: { id: string }[] };
  expect((await member.request.put(`/api/catalog/${courseSlug}/lessons/${lessons[0].id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);
  expect((await owner.request.post(`/api/communities/${slug}/posts`, { headers: { origin }, data: { categoryId: news.id, title: "Camp registration is open", body: doc("Sign up this week"),
    videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);
  expect((await member.request.post("/api/discover/saves", { headers: { origin }, data: { type: "course", id: created.id } })).ok()).toBe(true);

  // A pinned prayer shows in Recently saved, and opens itself.
  const prayer = await (await member.request.post("/api/account/prayers", { headers: { origin }, data: { action: "create", title: "Synthetic pinned prayer", body: "" } })).json() as { id: string };
  expect((await member.request.post("/api/account/pins", { headers: { origin }, data: { itemType: "prayer", itemId: prayer.id } })).ok()).toBe(true);
  await member.goto("/account/welcome");
  const body = member.locator("[data-personal-home-body]");
  await expect(body).toBeVisible();
  await expect(member.locator("[data-phone-header-row] [data-phone-destination]")).toHaveText("Personal");
  await expect(body.getByRole("heading", { level: 2 })).toHaveText(["Favorites", "Continue learning", "My communities", "Upcoming events", "Recently saved"]);
  // The verse: today's verse from the reader's content, a link to the reader, and a save that is the Bible's own bookmark.
  await expect(body.locator("[data-home-verse]")).toContainText("Verse of the day");
  await expect(body.locator("[data-home-verse] a")).toHaveAttribute("href", /^\/bible\?v=KJV&ref=[A-Z0-9.]+&verse=\d+$/);
  const save = body.locator("[data-home-verse]").getByRole("button", { name: "Save verse" });
  // The bookmark ends on the same edge as the book mark above it (the button keeps its 44px target).
  const edges = await body.locator("[data-home-verse]").evaluate((card) => [...card.querySelectorAll("p > svg, button > svg")].map((mark) => mark.getBoundingClientRect().right));
  expect(edges).toHaveLength(2);
  expect(Math.abs(edges[0]! - edges[1]!), JSON.stringify(edges)).toBeLessThanOrEqual(2);
  await save.click();
  await expect(body.locator("[data-home-verse]").getByRole("button", { name: "Remove saved verse" })).toHaveAttribute("aria-pressed", "true");
  await member.reload();
  await expect(body.locator("[data-home-verse]").getByRole("button", { name: "Remove saved verse" })).toBeVisible();
  // Favorites: Bible, Learning, Notes, Saved by default; Customize Home changes them.
  await expect(body.locator("[data-home-favorite]")).toHaveText(["Bible", "Learning", "Notes", "Prayer"]);
  await body.getByRole("button", { name: "Customize Home" }).last().click();
  const sheet = member.getByRole("dialog", { name: "Customize Home" });
  await Promise.all([member.waitForResponse((response) => response.url().endsWith("/api/account/home-prefs") && response.request().method() === "PUT" && response.ok()), sheet.locator('[data-home-customize-app="notes"]').click()]);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(body.locator("[data-home-favorite]")).toHaveText(["Bible", "Learning", "Prayer"]);
  // The choice is saved on the person's profile: it is still there after a reload.
  await member.reload();
  await expect(body.locator("[data-home-favorite]")).toHaveText(["Bible", "Learning", "Prayer"]);
  // The real screens behind each group.
  await expect(body.locator("[data-home-continue]")).toContainText("Walking with God");
  const communities = body.locator('[data-home-group="myCommunities"]');
  await expect(communities.getByRole("link", { name: /Youth Group/ })).toHaveAttribute("href", `/communities/${slug}/forum`);
  await expect(communities).toContainText(/\d+ new/);
  // Two members here: a count of 1 to 4 stays hidden.
  await expect(communities).not.toContainText(/\d+ members/);
  await expect(body.locator('[data-home-group="recentlySaved"]').getByRole("link", { name: /Synthetic pinned prayer/ })).toHaveAttribute("href", `/account/prayer?open=${prayer.id}`);
  await expect(body.locator("[data-home-event]")).toContainText("Sunday gathering");
  await expect(body.locator('[data-home-group="recentlySaved"]')).toContainText("Walking with God");
  // A group folds and opens again.
  const learning = body.locator('[data-home-group="continueLearning"]');
  await learning.getByRole("button", { name: "Continue learning" }).click();
  await expect(body.locator("[data-home-continue]")).toBeHidden();
  await learning.getByRole("button", { name: "Continue learning" }).click();
  await expect(body.locator("[data-home-continue]")).toBeVisible();

  // Every link and button in the body is a 44px target; no text under 12px.
  for (const target of await body.locator("a, button").all()) {
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await target.boundingBox();
    if (!box) continue;
    // A stretched link (the card's whole face) counts: the target is what a tap at its centre, 21px up and down, reaches.
    const hit = await target.evaluate((el, y) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2;
      return [y - 21, y + 21].every((at) => { const found = document.elementFromPoint(x, at); return !!found && (found === el || el.contains(found) || found.closest("a, button") === el); }); }, box.y + box.height / 2);
    expect(hit || box.height >= 44, `${await target.textContent()} ${JSON.stringify(box)}`).toBe(true);
  }
  const small = await body.evaluate((el) => [...el.querySelectorAll("*")].filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
    .filter((node) => parseFloat(getComputedStyle(node).fontSize) < 12).map((node) => node.textContent));
  expect(small).toEqual([]);
  for (const mode of ["light", "dark"] as const) {
    await scheme(member, mode);
    await member.evaluate(() => window.scrollTo(0, 0));
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${mode} overflow`).toBe(true);
    const result = await new AxeBuilder({ page: member }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} axe`).toEqual([]);
    await member.screenshot({ path: `${dir}/personal-home-390-${mode}.png` });
  }
  expect(errors).toEqual([]);
  await context.close();
});
