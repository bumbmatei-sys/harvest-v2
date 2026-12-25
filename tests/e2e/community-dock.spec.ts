import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// A community's bar on phones is the main app's dock: same pill, place and size, icons only, with the screen's create button in the round place beside it.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, deviceScaleFactor: 2 });
const headers = { origin };

const box = async (page: Page) => (await page.locator("[data-app-dock-panel]").boundingBox())!;
async function themed(page: Page, name: string) {
  // The blue mark is drawn by a part that arrives after the page.
  await expect(page.locator("[data-app-dock-panel] [data-glass-selection]")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
    await settleForAxe(page);
    await page.screenshot({ path: `audit-shots/dock-${name}-390-${scheme}.png` });
  }
}
/** Six looks at the bottom of the screen while the bar changes, filmed at a tenth of the speed once the new screen's bar is there. */
async function strip(page: Page, name: string, tap: () => Promise<void>, arrived: string) {
  const session = await page.context().newCDPSession(page);
  await session.send("Animation.enable");
  await session.send("Animation.setPlaybackRate", { playbackRate: 0.08 });
  const clip = { x: 0, y: 844 - 110, width: 390, height: 110 };
  await page.screenshot({ path: `audit-shots/dock-${name}-1.png`, clip });
  await tap();
  await page.locator(arrived).first().waitFor({ state: "attached" });
  // Never an empty bar: the icons it had are still fading out while the new ones come in.
  await expect(page.locator("[data-app-dock-panel] > nav[aria-hidden]")).toHaveCount(1);
  for (let frame = 2; frame <= 6; frame++) {
    await page.screenshot({ path: `audit-shots/dock-${name}-${frame}.png`, clip });
    await page.waitForTimeout(700);
  }
  await session.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await session.detach();
}

test("the community bar is the main dock, with create beside it, and changes into it", async ({ page, browser }) => {
  test.setTimeout(600_000);
  mkdirSync("audit-shots", { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `dock-${randomUUID().slice(0, 8)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const made = await (await page.request.post(endpoint, { headers, data: { name: "Young Adults", slug } })).json();
  const settings = await (await page.request.patch(`${endpoint}/${made.id}`, { headers, data: { version: made.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${endpoint}/${made.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);

  const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), member = await memberContext.newPage();
  try {
    await signIn(member);
    await member.goto(`/communities/${slug}`);
    await member.getByRole("button", { name: "Join", exact: true }).click();
    const dialog = member.getByRole("dialog", { name: /^Join / });
    await dialog.getByLabel("I confirm I am 18 or older").click();
    await dialog.getByRole("button", { name: "Join", exact: true }).click();
    await expect(dialog).toBeHidden();

    await member.goto("/account/communities");
    await expect(member.locator("[data-app-dock-panel]")).toBeVisible();
    const main = await box(member);
    await themed(member, "main");

    await member.goto(`/communities/${slug}/home`);
    const bar = member.locator("[data-community-phone-bar]");
    await expect(bar.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    const home = await box(member);
    // Without something to create, the pill takes the full width, at the main dock's height and inset.
    expect(Math.round(home.height)).toBe(Math.round(main.height));
    expect(Math.round(home.x)).toBe(Math.round(main.x));
    await expect(member.locator("[data-dock-create]")).toHaveCount(0);
    for (const tab of await bar.locator("[data-community-tab]").all()) {
      expect((await tab.innerText()).replace("Unread", "").trim()).toBe("");
      expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await themed(member, "home");

    // The forum's Write sits in the round place, level with the pill, which makes room for it.
    await bar.getByRole("link", { name: "Forum", exact: true }).click();
    await expect(member.getByRole("button", { name: "Write", exact: true })).toBeVisible();
    await expect.poll(async () => (await box(member)).width).toBeLessThan(home.width - 50);
    const narrow = await box(member), write = (await member.getByRole("button", { name: "Write", exact: true }).boundingBox())!;
    expect(write.width).toBeGreaterThanOrEqual(44);
    expect(write.x).toBeGreaterThanOrEqual(narrow.x + narrow.width);
    expect(Math.abs(write.y + write.height / 2 - (narrow.y + narrow.height / 2))).toBeLessThan(3);
    await themed(member, "forum");
    await member.getByRole("button", { name: "Write", exact: true }).click();
    await expect(member.getByRole("dialog")).toBeVisible();
    await member.keyboard.press("Escape");

    await bar.getByRole("link", { name: "Messages", exact: true }).click();
    await expect(member.getByRole("button", { name: "New message", exact: true })).toBeVisible();
    await themed(member, "messages");
    // Chat: only a host can add a channel.
    await bar.getByRole("link", { name: "Chat", exact: true }).click();
    await expect(bar.getByRole("link", { name: "Chat", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(member.locator("[data-chat-new]")).toHaveCount(0);
    await page.goto(`/communities/${slug}/chat`);
    await expect(page.locator("[data-chat-new]")).toBeVisible();
    await themed(page, "chat-host");
    // An open channel has no create button, so the pill takes the full width again.
    await page.getByRole("button", { name: /General/ }).filter({ visible: true }).first().click();
    await expect(page.locator("[data-dock-create]")).toHaveCount(0);
    await expect.poll(async () => Math.round((await box(page)).width)).toBe(Math.round(home.width));

    // Every section of the rail has a way in from the community's menu, in the founder's order, Moderation last.
    await page.goto(`/communities/${slug}/home`);
    await page.locator("[data-community-phone-header]").getByRole("button", { name: /^(Community menu|Menu, something to review)$/ }).click();
    const rows = (await page.getByRole("dialog").getByRole("button").allInnerTexts()).map((text) => text.split("\n")[0]);
    const order = rows.filter((row) => ["Points", "Members", "Products", "Moderation"].includes(row));
    expect(order).toEqual(["Points", "Members", "Products", "Moderation"]);
    await themed(page, "menu");
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByRole("dialog").getByRole("button", { name: "Points", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/communities/${slug}/points$`));

    // Leaving and entering: the pill is there in every frame.
    await member.emulateMedia({ colorScheme: "light" });
    await member.goto(`/communities/${slug}/home`);
    await strip(member, "leave", () => member.locator("[data-community-phone-header]").getByRole("link").first().click(), "[data-app-dock=personal]");
    await expect(member.locator("[data-community-phone-bar]")).toHaveCount(0);
    await strip(member, "enter", () => member.getByRole("link", { name: /Young Adults/ }).first().click(), "[data-community-phone-bar]");
    await expect(member.locator("[data-community-phone-bar]")).toBeVisible();
  } finally {
    await memberContext.close();
  }
});
