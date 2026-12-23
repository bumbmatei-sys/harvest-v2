import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// R5-4 Connect (navigation reference, Personal → Connect): the person's chats across their communities: private messages and chat channels, with Direct, Unread and Community chips,
// a new-chat button and rows that open the community's own screen. Synthetic data only. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
// A browser zone behind UTC: a row's time must be the viewer's own, not UTC's.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", timezoneId: "America/New_York" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };

async function person(page: Page, name: string) {
  await signIn(page, `r5n-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Connect: chats across communities, chips, new chat, and a row opens the community screen", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `r5n-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Young Adults", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const ruth = await context.newPage();
    await person(ruth, "Ruth Lane");
    expect((await ruth.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
    const state = await (await ruth.request.get(`/api/communities/${slug}/chat/state`)).json() as { channels: { id: string; name: string }[] };
    const general = state.channels.find((channel) => channel.name === "General")!.id;
    expect((await ruth.request.post(`/api/communities/${slug}/chat/channels/${general}/messages`, { headers, data: { client_id: randomUUID(), parent_id: null, body: "Bible study starts at 7 tonight.", mention_ids: [] } })).ok()).toBe(true);
    const people = (await (await ruth.request.get(`/api/communities/${slug}/chat/dms/people`)).json()) as { items: { id: string; name: string }[] };
    const paul = people.items.find((item) => item.name === "Paul Grant")!;
    expect((await ruth.request.post(`/api/communities/${slug}/chat/dms`, { headers, data: { targetUserId: paul.id, body: "I saved the lesson for you.", client_id: randomUUID() } })).ok()).toBe(true);

    await page.goto("/account/connect");
    const rows = page.getByTestId("chat-row"), chips = page.getByRole("navigation", { name: "Chat filters" });
    await expect(page.getByRole("button", { name: "Chats", exact: true })).toBeVisible();
    // The header names the screen.
    await expect(page.locator("[data-phone-header-row] [data-phone-destination]")).toHaveText("Connect");
    await expect(page.locator("[data-phone-header-row] [data-phone-destination]")).toBeVisible();
    await expect(rows.filter({ hasText: "Ruth Lane" })).toContainText("I saved the lesson for you.");
    await expect(rows.filter({ hasText: "General" })).toContainText("in Young Adults");
    await expect(page.getByTestId("unread-badge")).toHaveCount(2);
    const stamp = page.getByTestId("unread-badge").first().locator("time");
    const sent = new Date((await stamp.getAttribute("dateTime"))!);
    await expect(stamp).toHaveText(new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(sent));
    await page.getByRole("searchbox", { name: "Search connect" }).fill("lesson");
    await expect(rows).toHaveCount(1);
    await page.getByRole("button", { name: "Clear search" }).click();
    await audit(page, "connect-all");
    // Desktop: the same chats across the member shell's sheet.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(rows.first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `${dir}/connect-desktop-1440.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await chips.getByRole("button", { name: "Direct" }).click();
    await expect(rows).toHaveCount(1);
    await chips.getByRole("button", { name: "Community" }).click();
    await expect(rows.first()).toHaveAttribute("data-kind", "channel");
    await chips.getByRole("button", { name: "Unread" }).click();
    await expect(rows).toHaveCount(2);
    await chips.getByRole("button", { name: "All" }).click();

    // New chat: the one community goes straight to the people picker, and sending opens the conversation.
    await page.getByRole("button", { name: "New chat" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByPlaceholder("Search people").fill("Ruth");
    await dialog.getByRole("button", { name: "Ruth Lane" }).click();
    await dialog.locator("#dm-first-message").fill("See you tonight.");
    await dialog.getByRole("button", { name: "Send" }).click();
    await expect(page).toHaveURL(new RegExp(`/communities/${slug}/messages\\?c=`));
    await page.goBack();

    // Mark all read, from •••, through the communities' own read routes.
    await page.locator("[data-phone-more]").click();
    await page.getByRole("button", { name: "Mark all read" }).click();
    await expect(page.getByTestId("unread-badge")).toHaveCount(0);
    await audit(page, "connect-read");

    // A row opens the community's own screen.
    await rows.filter({ hasText: "General" }).click();
    await expect(page).toHaveURL(new RegExp(`/communities/${slug}/chat\\?channel=`));
  } finally { await context.close(); }
});
