import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Community phone screens from the founder's mockup (docs/design/communities-phone/community-reference.html), stage 1: the communities list, the
// header with its tabs, the bottom bar, Overview, About and the sheets, at 390px in light and dark (axe, 44px targets, no sideways scroll).
// The mockup's own text sizes (10 to 11px labels) are its design, so the Phase 0 "no text under 12px" rule is not applied to these screens.
// Synthetic people only (@example.invalid). Screenshots go to CP_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const dir = process.env.CP_SHOTS ?? "test-results/cp-shots";
const headers = { origin };

async function person(page: Page, name: string) {
  await signIn(page, `cp-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

test("community phone screens, stage 1: list, header, bar, Overview, About and sheets", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `cp-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const lesson = { title: "Welcome", published: true, body: doc("You are here.") };
  const course = await (await page.request.post(`${api}/catalog`, { headers, data: { kind: "course", slug: `foundations-${slug}`, title: "Foundations of faith", summary: "Build a steady foundation.", visibility: "listed", lessons: [lesson] } })).json();
  expect((await page.request.put(`${api}/catalog/${course.id}/state`, { headers, data: { version: course.version, state: "published" } })).status()).toBe(200);
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true, description: "A place to grow in faith." } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`${api}/communities/${community.id}/catalog/${course.id}`, { headers, data: { position: 0 } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  const categories = (await (await page.request.get(`${api}/communities/${community.id}/categories`)).json()) as { id: string }[];
  expect((await page.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId: categories[0].id, title: "Growing together in faith", body: doc("Welcome. What brought you here?"), videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);

  const ruthContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    const ruth = await ruthContext.newPage();
    ruth.on("pageerror", (error) => errors.push(error.message));
    await person(ruth, "Ruth Lane");
    expect((await ruth.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);

    // The communities list (navigation reference): the header says Connect (Communities is its second view), plain rows; a small member count is not shown.
    await ruth.goto("/account/communities");
    await expect(ruth.locator("[data-free-phone-header] [data-phone-destination]")).toHaveText("Connect");
    const row = ruth.locator("[data-joined-cards] a").first();
    await expect(row).toContainText("Harvest Community");
    await expect(row).toContainText(/Community|Private community/);
    await expect(row).not.toContainText("2 members");
    await row.click();
    await ruth.waitForURL(`**/communities/${slug}/home`);

    // Header: back, the logo and name with the member count, search, more; tabs Overview / Products (count) / About on Home only.
    const header = ruth.locator("[data-community-phone-header]").first();
    await expect(header.getByRole("link", { name: /My communities|Back/ })).toBeVisible();
    await expect(header.getByRole("button", { name: /Harvest Community, open the community menu/ })).toContainText("2 members");
    await expect(header.getByRole("button", { name: "Search", exact: true })).toBeVisible();
    await expect(header.getByRole("button", { name: "Community menu", exact: true })).toBeVisible();
    await expect(header.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await expect(header.getByRole("link", { name: /^Products/ })).toContainText("1");
    // Bottom bar: Home, Chat, Forum, Events, Messages with labels; Home is the active one.
    const bar = ruth.locator("[data-community-phone-bar]");
    for (const label of ["Home", "Chat", "Forum", "Events", "Messages"]) await expect(bar.getByRole("link", { name: label })).toBeVisible();
    await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    // Overview: hero, featured products, latest activity, join the conversation.
    const overview = ruth.locator("[data-community-overview]");
    await expect(overview.getByRole("heading", { level: 1, name: "Harvest Community" })).toBeVisible();
    await expect(overview.getByText("Joined", { exact: true })).toBeVisible();
    await expect(overview.getByRole("heading", { name: "Featured products" })).toBeVisible();
    await expect(overview.locator("[data-product-card]")).toContainText("Foundations of faith");
    await expect(overview.getByRole("heading", { name: "Latest activity" })).toBeVisible();
    await expect(overview.getByText("Growing together in faith")).toBeVisible();
    await expect(overview.getByRole("heading", { name: "Join the conversation" })).toBeVisible();
    await audit(ruth, "overview");

    // Sheets: the community menu, members, a member profile, rules, invite, notifications and search.
    await header.getByRole("button", { name: /open the community menu/ }).click();
    const menu = ruth.getByRole("dialog", { name: "Harvest Community" });
    for (const label of ["Community page", "Products", "Members", "Community rules", "Notifications"]) await expect(menu.getByRole("button", { name: new RegExp(`^${label}`) })).toBeVisible();
    await audit(ruth, "menu-sheet");
    await menu.getByRole("button", { name: "Members", exact: true }).click();
    const members = ruth.getByRole("dialog", { name: "Members" });
    await members.getByRole("searchbox", { name: "Search members" }).fill("paul");
    await expect(members.getByRole("button", { name: /Paul Grant/ })).toContainText("Owner");
    await members.getByRole("button", { name: /Paul Grant/ }).click();
    const profile = ruth.getByRole("dialog", { name: "Member profile" });
    await expect(profile.getByRole("link", { name: "Send message" })).toBeVisible();
    await audit(ruth, "profile-sheet");
    await ruth.keyboard.press("Escape");
    await header.getByRole("button", { name: "Community menu", exact: true }).click();
    await ruth.getByRole("button", { name: /^Notifications/ }).click();
    const notifications = ruth.getByRole("dialog", { name: "Notifications" });
    const announcements = notifications.getByRole("switch", { name: "Announcements" });
    await expect(announcements).toHaveAttribute("aria-checked", "true");
    await announcements.click();
    await expect(announcements).toHaveAttribute("aria-checked", "false");
    await announcements.click();
    await ruth.keyboard.press("Escape");
    // Activity: the community's notification list as a full-height sheet.
    await header.getByRole("button", { name: "Community menu", exact: true }).click();
    await ruth.getByRole("button", { name: /^Activity/ }).click();
    const activity = ruth.getByRole("dialog", { name: "Activity" });
    await expect(activity).toBeVisible();
    await expect(activity.getByText("You are all caught up")).toBeVisible();
    await audit(ruth, "activity-sheet");
    await ruth.keyboard.press("Escape");
    await header.getByRole("button", { name: "Search", exact: true }).click();
    const search = ruth.getByRole("dialog", { name: "Search community" });
    await search.getByRole("searchbox", { name: "Search community" }).fill("found");
    await expect(search.getByRole("button", { name: "Foundations of faith" })).toBeVisible();
    await audit(ruth, "search-sheet");
    await ruth.keyboard.press("Escape");
    await overview.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(ruth.getByRole("dialog", { name: "Invite someone in" }).getByRole("textbox", { name: "Community address" })).toHaveValue(new RegExp(`/communities/${slug}`));
    await ruth.keyboard.press("Escape");

    // About: hero, a little about us, hosts, inside this community, community information.
    await header.getByRole("link", { name: "About" }).click();
    const about = ruth.locator("[data-community-about]");
    await expect(about.getByRole("heading", { name: "A little about us" })).toBeVisible();
    await expect(about.getByText("Paul Grant")).toBeVisible();
    await expect(about.getByRole("heading", { name: "Community information" })).toBeVisible();
    await about.getByRole("button", { name: "Community rules" }).click();
    await expect(ruth.getByRole("dialog", { name: "Community guidelines" })).toBeVisible();
    await ruth.keyboard.press("Escape");
    await audit(ruth, "about");
    // The tabs are Home-only: the forum shows the bar but no tabs.
    // Scrolling down slides the bar away; scrolling up brings it back (shared phone scroll chrome).
    await ruth.evaluate(() => window.scrollTo(0, 0));
    await bar.getByRole("link", { name: "Forum" }).click();
    await ruth.waitForURL(`**/communities/${slug}/forum`);
    await expect(ruth.locator("[data-community-phone-header]").first().getByRole("link", { name: "Overview" })).toHaveCount(0);
  } finally { await ruthContext.close(); }
  expect(errors).toEqual([]);
});
