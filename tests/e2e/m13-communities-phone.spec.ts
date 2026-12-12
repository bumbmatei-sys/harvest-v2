import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Harvest Mobile M13, the free personal app part (founder approval of 11 Dec 2026, mobile list area 3, no new kit item): My communities on phones
// (search, chips, count, Eden 26 cover cards with Chat and Messages and their unread counts) and private messages (Eden 23: People you can message
// with Say hi, the new message screen full screen, the conversation full screen with a back arrow), at 390 and 360, light and dark (axe, 44px
// targets, no sideways scroll, no text under 12px: the Phase 0 audit's checks), and 1440 where the desktop screens stay as they were.
// Synthetic people only (@example.invalid). Screenshots go to M13_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
/** The visible height of a compact control: its 44px box less the 6px insets of the ::before that draws its pill. */
const pill = (locator: Locator) => locator.evaluate((el) => { const before = getComputedStyle(el, "::before"); return el.getBoundingClientRect().height - parseFloat(before.top) - parseFloat(before.bottom); });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.M13_SHOTS ?? "test-results/m13-shots";
const mail = () => `m13-${randomUUID()}@example.invalid`;

async function person(page: Page, name: string) {
  await signIn(page, mail());
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function join(page: Page, slug: string) {
  await page.goto(`/communities/${slug}`);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /^Join / });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await page.waitForURL(/\/(forum|chat)/);
}
/** Visible text under 12px (the Phase 0 audit's rule). */
const smallText = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim(), parent = node.parentElement;
    if (!text || !parent || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) continue;
    if (parseFloat(getComputedStyle(parent).fontSize) >= 11.95) continue;
    const box = parent.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || box.right <= 0 || box.left >= innerWidth || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    found.push(`${parent.tagName} "${text.slice(0, 24)}"`);
  }
  return found;
});
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone = true) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    // Desktop keeps its own rail badge (10px, unchanged by this PR); the Phase 0 text rule is checked on the phone screens.
    if (phone) expect.soft(await smallText(page), `${name} ${mode} text under 12px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function phoneOf(browser: Browser, owner: Page, width = 390) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}

test("M13 on phones: my communities with chat and private messages; desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  await person(owner, "Pastor Daniel Brooks");
  const headers = { origin };
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `m13-${randomUUID().slice(0, 8)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const community = await (await owner.request.post(endpoint, { headers, data: { name: "Bible Study", slug } })).json();
  const settings = await (await owner.request.patch(`${endpoint}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${endpoint}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);

  const ruthContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const samContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    const ruth = await ruthContext.newPage(), sam = await samContext.newPage();
    for (const page of [owner, ruth, sam]) page.on("pageerror", (error) => errors.push(error.message));
    await person(ruth, "Ruth Adams");
    await person(sam, "Samuel Cole");
    await join(ruth, slug);
    await join(sam, slug);
    // Sam writes in General and sends Ruth a private message, so Ruth has unread chat and one unread conversation.
    const general = ((await (await sam.request.get(`/api/communities/${slug}/chat/state`)).json()) as { channels: { id: string; name: string }[] }).channels[0];
    await sam.goto(`/communities/${slug}/chat?channel=${general.id}`);
    await sam.getByRole("textbox", { name: "Write a message", exact: true }).fill("Welcome to study, everyone.");
    await sam.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(sam.locator("article").getByText("Welcome to study, everyone.", { exact: true })).toBeVisible();
    await sam.goto(`/communities/${slug}/messages`);
    await sam.getByRole("button", { name: "New message", exact: true }).click();
    const start = sam.getByRole("dialog", { name: "New message" });
    await start.getByRole("textbox", { name: "Search people" }).fill("Ruth");
    await start.getByRole("button", { name: "Ruth Adams", exact: true }).click();
    await start.getByRole("textbox", { name: "Write to Ruth Adams" }).fill("Peace, Ruth. See you Thursday?");
    await start.getByRole("button", { name: "Send", exact: true }).click();
    await expect(start).toBeHidden();

    // Desktop 1440 stays as it was: the title, Discover, the four section cards with rows and Open; no phone search, chips or cover cards.
    await ruth.goto("/account/communities");
    await expect(ruth.getByRole("heading", { level: 1, name: "My communities" })).toBeVisible();
    await expect(ruth.getByRole("link", { name: "Discover", exact: true }).first()).toBeVisible();
    await expect(ruth.getByRole("link", { name: "Open", exact: true })).toBeVisible();
    await expect(ruth.getByRole("search", { name: "Search communities" })).toBeHidden();
    await expect(ruth.locator("[data-joined-cards]")).toBeHidden();
    await audit(ruth, "desktop-1440-communities", false);
    await ruth.goto(`/communities/${slug}/messages`);
    await expect(ruth.locator("[data-dm-people]")).toHaveCount(0);
    await audit(ruth, "desktop-1440-messages", false);

    const phone = await phoneOf(browser, ruth);
    phone.on("pageerror", (error) => errors.push(error.message));
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      // Your communities (Eden 26 card): search, chips, count, the card with Chat and Messages and their unread counts; no page title.
      await phone.goto("/account/communities");
      await expect(phone.getByRole("search", { name: "Search communities" })).toBeVisible();
      await expect(phone.getByRole("heading", { level: 1, name: "My communities" })).toHaveClass(/sr-only/);
      await expect(phone.locator("[data-phone-count]")).toHaveText("1 community");
      const card = phone.locator("[data-joined-cards] [data-slot=listing-owned-card]");
      await expect(card).toHaveCount(1);
      await expect(card).toContainText("Bible Study");
      await expect(card).toContainText("Member");
      await expect(card.getByRole("link", { name: "Chat, 1 unread message" })).toBeVisible();
      await expect(card.getByRole("link", { name: "Messages, 1 conversation with unread messages" })).toBeVisible();
      await expect(phone.getByText("No invitations.")).toBeHidden();
      // Compact density (founder, 11 Dec 2026, "the filters and buttons are too big"): 44px targets, 32px visible pills.
      expect(await pill(card.getByRole("link", { name: "Chat, 1 unread message" }))).toBeLessThanOrEqual(34);
      expect(await pill(phone.getByRole("navigation", { name: "Show" }).getByRole("link").first())).toBeLessThanOrEqual(34);
      await audit(phone, `communities-${width}`);
    }
    // Chips: an empty kind shows the one illustrated empty state; a search with no match says so.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "Invited" }).click();
    await expect(phone).toHaveURL(/show=invited/);
    await expect(phone.locator("[data-phone-count]")).toHaveText("0 communities");
    await expect(phone.getByRole("heading", { name: "No communities here yet" })).toBeVisible();
    await expect(phone.locator("[data-joined-cards]")).toHaveCount(0);
    await expect(phone.getByText("No invitations.")).toBeHidden();
    await audit(phone, "communities-390-invited");
    await phone.goto("/account/communities");
    await phone.getByRole("searchbox", { name: "Search communities" }).fill("zzz");
    await phone.getByRole("searchbox", { name: "Search communities" }).press("Enter");
    await expect(phone).toHaveURL(/q=zzz/);
    await expect(phone.getByRole("heading", { name: "No community found" })).toBeVisible();
    await phone.goto("/account/communities?q=bible");
    await expect(phone.locator("[data-phone-count]")).toHaveText("1 community");

    // Messages (Eden 23): the conversation list, then People you can message with Say hi; Pastor Daniel is suggested, Samuel (already talking) is not.
    await phone.locator("[data-joined-cards]").getByRole("link", { name: /^Messages/ }).click();
    await expect(phone).toHaveURL(new RegExp(`/communities/${slug}/messages$`));
    const people = phone.locator("[data-dm-people]");
    await expect(people.getByRole("heading", { name: "People you can message" })).toBeVisible();
    await expect(people.getByRole("button", { name: "Say hi to Pastor Daniel Brooks" })).toBeVisible();
    await expect(people.getByRole("button", { name: "Say hi to Samuel Cole" })).toHaveCount(0);
    await expect(people).toContainText("Owner");
    expect(await pill(people.getByRole("button", { name: "Say hi to Pastor Daniel Brooks" }))).toBeLessThanOrEqual(34);
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await audit(phone, `messages-${width}`);
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    // A row opens the member's profile with Message; Say hi opens the new message screen full screen with the person chosen.
    await people.locator("[data-dm-person]").first().click();
    await expect(phone.getByRole("dialog", { name: "Member profile" })).toContainText("Pastor Daniel Brooks");
    await expect(phone.getByRole("dialog", { name: "Member profile" }).getByRole("button", { name: "Message" })).toBeVisible();
    await audit(phone, "messages-390-profile");
    await phone.getByRole("button", { name: "Back to chat" }).click();
    await people.getByRole("button", { name: "Say hi to Pastor Daniel Brooks" }).click();
    const hello = phone.getByRole("dialog", { name: "New message" });
    const box = await hello.boundingBox();
    expect(box?.width).toBe(390);
    expect(box?.height).toBe(844);
    await expect(hello.getByRole("textbox", { name: "Write to Pastor Daniel Brooks" })).toBeVisible();
    await audit(phone, "messages-390-say-hi");
    await hello.getByRole("textbox", { name: "Write to Pastor Daniel Brooks" }).fill("Hello pastor, thank you for Sunday.");
    await hello.getByRole("button", { name: "Send", exact: true }).click();
    await expect(hello).toBeHidden();
    // The conversation is full screen with a back arrow; no community header or bottom bar.
    await expect(phone.getByRole("heading", { name: "Pastor Daniel Brooks", exact: true })).toBeVisible();
    await expect(phone.locator("article").getByText("Hello pastor, thank you for Sunday.", { exact: true })).toBeVisible();
    await expect(phone.getByRole("button", { name: "Back to messages" })).toBeVisible();
    await expect(phone.getByRole("navigation", { name: "Community" })).toBeHidden();
    await audit(phone, "conversation-390");
    await phone.getByRole("button", { name: "Back to messages" }).click();
    await expect(phone.locator("[data-dm-people]")).toHaveCount(0);
    // Samuel's conversation is read once opened.
    await phone.getByRole("navigation", { name: "Messages", exact: true }).getByRole("button", { name: /^Samuel Cole/ }).click();
    await expect(phone.locator("article").getByText("Peace, Ruth. See you Thursday?", { exact: true })).toBeVisible();
    await expect.poll(async () => ((await (await phone.request.get(`/api/communities/${slug}/chat/state`)).json()) as { dm: { unreadConversations: number } }).dm.unreadConversations).toBe(0);

    // Chat from My communities: the channel list full screen, then the channel full screen with its back arrow.
    await phone.goto("/account/communities");
    await phone.locator("[data-joined-cards]").getByRole("link", { name: /^Chat/ }).click();
    await expect(phone).toHaveURL(new RegExp(`/communities/${slug}/chat$`));
    await expect(phone.getByRole("heading", { name: "Channels", exact: true })).toBeVisible();
    await audit(phone, "chat-390");
    await phone.getByRole("navigation", { name: "Channels" }).getByRole("button", { name: /^General/ }).click();
    await expect(phone.locator("article").getByText("Welcome to study, everyone.", { exact: true })).toBeVisible();
    await expect(phone.getByRole("button", { name: "Back to channels" })).toBeVisible();
    await audit(phone, "chat-390-channel");
    // Everything is read now: the card shows no counts. Opening the channel records it as read in a request the screen does not wait for,
    // so load the page again until the server has it.
    await expect(async () => {
      await phone.goto("/account/communities");
      await expect(phone.locator("[data-joined-cards]").getByRole("link", { name: "Chat", exact: true })).toBeVisible({ timeout: 2_000 });
      await expect(phone.locator("[data-joined-cards]").getByRole("link", { name: "Messages", exact: true })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await phone.context().close();
  } finally {
    await ruthContext.close();
    await samContext.close();
  }
  expect(errors).toEqual([]);
});
