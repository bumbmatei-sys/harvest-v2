import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Archiving a community: members keep reading, nothing new is written and nobody joins, it leaves the public page, and "Bring back" restores it.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const headers = { origin };
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function picture(page: Page, name: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `audit-shots/community-${name}.png` });
}

test("an owner archives a community and brings it back", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  mkdirSync("audit-shots", { recursive: true });
  await owner.setViewportSize({ width: 390, height: 844 });
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `arch-${randomUUID().slice(0, 8)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const made = await (await owner.request.post(endpoint, { headers, data: { name: "Young Adults", slug } })).json();
  const settings = await (await owner.request.patch(`${endpoint}/${made.id}`, { headers, data: { version: made.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${endpoint}/${made.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  const categories = await (await owner.request.get(`${endpoint}/${made.id}/categories`)).json() as { items?: { id: string }[] } | { id: string }[];
  const categoryId = (Array.isArray(categories) ? categories : categories.items!)[0].id;

  const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), member = await memberContext.newPage();
  const otherContext = await browser.newContext({ reducedMotion: "reduce" }), other = await otherContext.newPage();
  try {
    await signIn(member);
    await member.goto(`/communities/${slug}`);
    await member.getByRole("button", { name: "Join", exact: true }).click();
    const dialog = member.getByRole("dialog", { name: /^Join / });
    await dialog.getByLabel("I confirm I am 18 or older").click();
    await dialog.getByRole("button", { name: "Join", exact: true }).click();
    await expect(dialog).toBeHidden();
    const post = () => member.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId, title: "Saturday", body: doc("See you there.") } });
    expect((await post()).ok()).toBe(true);

    await owner.goto(`${endpoint.replace("/api", "")}/${made.id}/edit`);
    const sheet = owner.locator("[data-community-archive]");
    await expect(async () => {
      await owner.getByRole("button", { name: "More actions" }).click({ timeout: 2_000 });
      await owner.getByRole("menuitem", { name: "Archive" }).click({ timeout: 2_000 });
      await expect(sheet).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(sheet.getByText("Members can still read it")).toBeVisible();
    await picture(owner, "archive-390");
    await sheet.getByRole("button", { name: "Archive community" }).click();
    await owner.waitForURL(/view=archived/);
    await expect(owner.getByRole("button", { name: "Bring back Young Adults" })).toBeVisible();
    // Both lists are one tap apart, and an empty Active list never says there are no communities at all.
    await expect(owner.getByRole("link", { name: "Archived", exact: true }).filter({ visible: true })).toHaveAttribute("aria-current", "page");
    await picture(owner, "archived-list-390");
    await owner.getByRole("link", { name: "Active", exact: true }).filter({ visible: true }).click();
    await expect(owner.getByText("No active communities").filter({ visible: true })).toHaveCount(1);
    await owner.goto(`/workspaces/${tenant}/communities?view=archived`);
    await owner.setViewportSize({ width: 1440, height: 900 });
    await picture(owner, "archived-list-1440");

    // The member reads it, is told once, and nothing new goes in. A stranger can no longer open its page or join.
    await member.goto(`/communities/${slug}/forum`);
    await expect(member.locator("[data-community-archived]")).toContainText("This community is archived.");
    await expect(member.getByText("Saturday").first()).toBeVisible();
    await picture(member, "archived-member-390");
    await member.getByRole("link", { name: /Saturday/ }).filter({ visible: true }).first().click();
    await member.waitForURL(/\/posts\//);
    await expect(member.getByText("See you there.").filter({ visible: true }).first()).toBeVisible();
    await expect(member.getByRole("textbox", { name: "Write a comment" })).toHaveCount(0);
    await picture(member, "archived-post-390");
    await member.goto(`/communities/${slug}/chat`);
    await expect(member.getByRole("button", { name: /Invite someone/ })).toHaveCount(0);
    await member.getByRole("button", { name: /General/ }).first().click();
    await expect(member.getByText("Loading messages")).toHaveCount(0);
    const line = member.getByText("This community is archived.", { exact: true }).filter({ visible: true });
    await expect(line).toBeVisible();
    const bar = (await member.locator("[data-community-phone-bar]").boundingBox())!, said = (await line.boundingBox())!;
    expect(said.y + said.height).toBeLessThanOrEqual(bar.y);
    await picture(member, "archived-chat-390");
    await member.goto(`/communities/${slug}/messages`);
    await expect(member.getByRole("button", { name: "New message", exact: true })).toHaveCount(0);
    await expect(member.locator("[data-community-archived]")).toContainText("This community is archived.");
    await picture(member, "archived-messages-390");
    // The server refuses a new channel too, even for the owner.
    const channel = await owner.request.post(`/api/communities/${slug}/chat/channels`, { headers, data: { name: "Late", emoji: null, description: null, posting: "members", accessMode: "all", minRole: "member", slowModeSeconds: 0, position: 1, archived: false } });
    expect(channel.status()).toBe(409);
    const refused = await post();
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "This community is archived." });
    const notices = await (await member.request.get(`/api/communities/${slug}/notifications`)).json() as { items: { kind: string }[] };
    expect(notices.items.filter((item) => item.kind === "archived")).toHaveLength(1);
    await signIn(other);
    expect((await other.goto(`/communities/${slug}`))!.status()).toBe(404);
    expect((await other.request.post(`/api/communities/${slug}/join`, { headers, data: { adult: true, rulesVersion: 0, questionsVersion: 0, answers: {} } })).ok()).toBe(false);

    await owner.goto(`/workspaces/${tenant}/communities/${made.id}/edit`);
    await expect(owner.getByText("Young Adults is archived")).toBeVisible();
    await picture(owner, "archived-setup-1440");
    await expect(async () => {
      await owner.getByRole("button", { name: "Bring back Young Adults" }).click({ timeout: 2_000 });
      await expect(owner.getByText("Young Adults is archived")).toHaveCount(0, { timeout: 8_000 });
    }).toPass({ timeout: 30_000 });
    expect((await post()).ok()).toBe(true);
    expect((await other.goto(`/communities/${slug}`))!.status()).toBe(200);
  } finally {
    await memberContext.close();
    await otherContext.close();
  }
});
