import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { webkitNoise } from "./helpers/webkit";

// Community phone screens from the founder's mockup, stage 3: the Chat channel list, a channel room, the Messages list and a private conversation
// (bubbles, the floating composer above the bar) at 390px in light and dark. Synthetic data only; screenshots go to CP_SHOTS.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const dir = process.env.CP_SHOTS ?? "test-results/cp-shots";
const headers = { origin };
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function person(page: Page, name: string) {
  await signIn(page, `cpc-${randomUUID()}@example.invalid`);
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

test("community phone screens, stage 3: Chat, channel room, Messages and a private conversation", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => { if (!webkitNoise(page, error.message)) errors.push(error.message); });
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `cpc-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  expect((await page.request.post(`/api/communities/${slug}/chat/channels`, { headers, data: { name: "Prayer requests", emoji: null, description: "Share what we can pray for." } })).ok()).toBe(true);
  void doc;

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    const ruth = await context.newPage();
    ruth.on("pageerror", (error) => { if (!webkitNoise(ruth, error.message)) errors.push(error.message); });
    await person(ruth, "Ruth Lane");
    expect((await ruth.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
    const state = await (await ruth.request.get(`/api/communities/${slug}/chat/state`)).json() as { channels: { id: string; name: string }[] };
    const general = state.channels.find((channel) => channel.name === "General")!.id;
    expect((await page.request.post(`/api/communities/${slug}/chat/channels/${general}/messages`, { headers, data: { client_id: randomUUID(), parent_id: null, body: "Good morning, everyone.", mention_ids: [] } })).ok()).toBe(true);

    // The channel list: heading, Mark all read with the unread badge, rows with the last message, the Community card.
    await ruth.goto(`/communities/${slug}/chat`);
    const list = ruth.locator("[data-phone-channels]");
    await expect(list.getByRole("heading", { level: 1, name: "Chat" })).toBeVisible();
    await expect(list.getByRole("button", { name: /^General/ })).toContainText("Good morning, everyone.");
    await expect(list.getByLabel("1 unread message")).toBeVisible();
    for (const name of ["Members", "Community rules"]) await expect(list.getByRole("button", { name })).toBeVisible();
    await audit(ruth, "chat-list");
    await list.getByRole("button", { name: "Mark all read" }).click();
    await expect(list.getByLabel("1 unread message")).toHaveCount(0);
    await list.getByRole("button", { name: "Members" }).click();
    await expect(ruth.getByRole("dialog", { name: "Members" })).toBeVisible();
    await ruth.keyboard.press("Escape");

    // A channel room: the community header and the bar stay; bubbles with "name · time"; the composer floats above the bar.
    await list.getByRole("button", { name: /^General/ }).click();
    const bar = ruth.locator("[data-community-phone-bar]"), composer = ruth.getByRole("textbox", { name: "Write a message" });
    await expect(bar).toBeVisible();
    await expect(ruth.locator("[data-cp-meta]").filter({ hasText: "Paul Grant" })).toBeVisible();
    const box = (await composer.boundingBox())!, barBox = (await bar.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(barBox.y);
    await composer.fill("Thank you, Paul.");
    await ruth.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(ruth.locator("[data-cp-mine]").getByText("Thank you, Paul.")).toBeVisible();
    await expect(ruth.locator("[data-cp-meta]").filter({ hasText: "You" })).toBeVisible();
    await audit(ruth, "chat-room");

    // Messages: start a private conversation with Paul, then the list and the room.
    await page.goto(`/communities/${slug}/messages`);
    const people = (await (await ruth.request.get(`/api/communities/${slug}/chat/dms/people`)).json()) as { items: { id: string; name: string }[] };
    const paul = people.items.find((item) => item.name === "Paul Grant")!;
    expect((await ruth.request.post(`/api/communities/${slug}/chat/dms`, { headers, data: { targetUserId: paul.id, body: "Looking forward to Sunday!", client_id: randomUUID() } })).ok()).toBe(true);
    await page.goto(`/communities/${slug}/messages`);
    const messages = page.locator("[data-phone-messages]");
    await expect(messages.getByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
    // The new-message button is the round one beside the dock.
    await expect(page.locator("[data-dm-new]")).toHaveAccessibleName("New message");
    await audit(page, "messages-list");
    await messages.getByRole("searchbox", { name: "Search messages" }).fill("zzz");
    await expect(messages.getByText("No conversations found")).toBeVisible();
    await messages.getByRole("searchbox", { name: "Search messages" }).fill("ruth");
    await messages.getByRole("button", { name: /^Ruth Lane/ }).click();
    await expect(page.locator("[data-cp-meta]").filter({ hasText: "Ruth Lane" })).toBeVisible();
    await expect(page.locator("[data-community-phone-bar]")).toBeVisible();
    await audit(page, "messages-room");
  } finally { await context.close(); }
  expect(errors).toEqual([]);
});

test("a phone reload returns to the open channel with the half-typed message; Back goes to the list once", async ({ page }) => {
  test.setTimeout(600_000);
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `cpc-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  expect((await page.request.post(`/api/communities/${slug}/chat/channels`, { headers, data: { name: "Prayer requests", emoji: null, description: "Share what we can pray for." } })).ok()).toBe(true);

  await page.goto(`/communities/${slug}/about`);
  await page.goto(`/communities/${slug}/chat`);
  const list = page.locator("[data-phone-channels]"), composer = page.getByRole("textbox", { name: "Write a message" });
  await list.getByRole("button", { name: /^Prayer requests/ }).click();
  await expect(page).toHaveURL(/\?channel=/);
  await composer.fill("Half a thought");
  await page.reload();
  await expect(composer).toHaveValue("Half a thought");
  await page.goBack();
  await expect(list).toBeVisible();
  await expect(composer).toBeHidden();
  await expect(page).not.toHaveURL(/channel=/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/communities/${slug}/about$`));

  // The screen's own back button leaves no channel in the address, and an address naming no channel of theirs opens the list.
  await page.goto(`/communities/${slug}/chat`);
  await list.getByRole("button", { name: /^General/ }).click();
  await expect(page).toHaveURL(/\?channel=/);
  await page.getByRole("button", { name: /channels/i }).first().click();
  await expect(list).toBeVisible();
  await expect(page).not.toHaveURL(/channel=/);
  await page.goto(`/communities/${slug}/chat?channel=${randomUUID()}`);
  await expect(list).toBeVisible();
  await expect(composer).toBeHidden();
  await expect(page).not.toHaveURL(/channel=/);
});
