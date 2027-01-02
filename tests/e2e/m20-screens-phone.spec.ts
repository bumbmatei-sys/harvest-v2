import { openPart } from "./helpers/community-editor";
import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// M20 screens for the merged server work (#540 personal invite links, #541 community calendar feed, #542 support threads; founder approval of the mobile
// kit lists, 11 Dec 2026, area 8, reuse only). Member and host roles at 390 and 360, light and dark (axe, 44px targets, no sideways scroll), and desktop
// 1440 where the desktop community UI has the same entry point. Synthetic data only (@example.invalid). Screenshots go to M20S_SHOTS.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.M20S_SHOTS ?? "test-results/m20s-shots";
const headers = { origin };

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, { phone = true, scope = "main" }: { phone?: boolean; scope?: string } = {}) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function personOn(browser: Browser, name: string, width = 390, height = 844) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage(), email = await signIn(page, `m20s-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  return { context, page, email };
}
// Desktop keeps the Chats and Support segments; phones show Support as the "Community support" row of the Messages list (founder mockup).
const segment = (page: Page, name: "Chats" | "Support") => page.getByRole("navigation", { name: "Messages views" }).getByRole("button", { name: new RegExp(`^${name}`) }).or(page.locator("[data-support-row]")).filter({ visible: true }).first();
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

/**
 * Closes the open conversation and presses the "Closed" tab before the change has answered: the tab's list, read before the change, must be
 * asked for again at once. Leaves the conversation open again, on the "Open" tab.
 */
async function tabWhileChanging(page: Page) {
  const closed = /\/chat\/support\?scope=inbox&status=closed$/, change = /\/chat\/support$/;
  const gate = () => { let open!: () => void; return { wait: new Promise<void>((resolve) => { open = resolve; }), open }; };
  const changed = gate(), asked = gate(), listed = gate();
  let held = false;
  await page.route(change, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await changed.wait;
    await route.fallback();
  });
  await page.route(closed, async (route) => {
    if (held) return route.fallback();
    held = true;
    const response = await route.fetch();
    asked.open();
    await listed.wait;
    await route.fulfill({ response }).catch(() => undefined);
  });
  // Just after a poll, so the next one is far off and cannot fill the list by itself.
  await page.waitForResponse((response) => /\/chat\/support$/.test(response.url()) && response.request().method() === "GET", { timeout: 40_000 });
  await page.getByRole("button", { name: "Conversation actions" }).click();
  await page.getByRole("menuitem", { name: "Close conversation" }).click();
  const tabs = page.locator("[data-support-list=host]").getByRole("navigation", { name: "Conversation status" });
  await tabs.getByRole("button", { name: "Closed", exact: true }).click();
  await asked.wait;
  const done = page.waitForResponse((response) => change.test(response.url()) && response.request().method() === "PATCH");
  changed.open();
  await done;
  listed.open();
  await expect(page.locator("[data-support-thread]")).toHaveCount(1, { timeout: 5_000 });
  await page.unroute(change);
  await page.unroute(closed);
  await page.getByRole("button", { name: "Conversation actions" }).click();
  await page.getByRole("menuitem", { name: "Reopen" }).click();
  await tabs.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.locator("[data-support-thread]")).toHaveCount(1);
}

/**
 * Does `act` while an answer of the support inbox is on its way (read from the server before it), lets that answer through, and waits for one
 * more poll of the list, which no longer holds the conversation.
 */
async function acrossPolls(page: Page, act: () => Promise<void>) {
  const list = /\/chat\/support\?scope=inbox/;
  let release!: () => void, asked!: () => void, held = false;
  const letGo = new Promise<void>((resolve) => { release = resolve; }), waiting = new Promise<void>((resolve) => { asked = resolve; });
  await page.route(list, async (route) => {
    if (held) return route.fallback();
    held = true;
    const response = await route.fetch();
    asked();
    await letGo;
    await route.fulfill({ response }).catch(() => undefined);
  });
  await waiting;
  await act();
  release();
  await page.waitForResponse((response) => list.test(response.url()), { timeout: 40_000 });
  await page.waitForResponse((response) => list.test(response.url()), { timeout: 40_000 });
  await page.waitForTimeout(500);
  await page.unroute(list);
}

test("M20 screens: invite links, calendar sync and support for members and hosts", async ({ browser }) => {
  test.setTimeout(1_200_000);
  await mkdir(dir, { recursive: true });
  const owner = await personOn(browser, "Grace Owner", 1440, 900);
  const errors: string[] = [];
  owner.page.on("pageerror", (error) => errors.push(error.message));
  const tenant = (await (await owner.page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `screens-${Date.now().toString(36)}`, api = `/api/workspaces/${tenant}/communities`, name = "Sunday Circle";
  const community = (await (await owner.page.request.post(api, { headers, data: { name, slug } })).json()) as { id: string };
  let current = (await (await owner.page.request.get(`${api}/${community.id}`)).json()) as { version: number; memberInvitesEnabled: boolean; allowInvite: boolean };
  expect(current.memberInvitesEnabled).toBe(false);
  current = await (await owner.page.request.patch(`${api}/${community.id}`, { headers, data: { version: current.version, visibility: "listed", allowOpen: true, allowInvite: true } })).json();
  expect((await owner.page.request.post(`${api}/${community.id}/publish`, { headers, data: { version: current.version, published: true } })).ok()).toBe(true);

  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const member = await personOn(browser, "Ruth Member"), moderator = await personOn(browser, "Mark Moderator");
  for (const context of [member, moderator]) context.page.on("pageerror", (error) => errors.push(error.message));
  try {
    const userId = async (email: string) => (await admin.query<{ id: string }>("select id from users where email = $1", [email])).rows[0].id;
    const enrol = async (user: string, role: string) => {
      await admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status,joined_at) values($1,$2,$3,$4,'active',now()) on conflict (tenant_id, community_id, user_id) do update set status='active', role=excluded.role",
        [tenant, community.id, user, role]);
      await admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant') on conflict do nothing", [tenant, user, community.id]);
    };
    const memberId = await userId(member.email), moderatorId = await userId(moderator.email);
    await enrol(memberId, "member");
    await enrol(moderatorId, "moderator");
    const root = `/communities/${slug}`, phone = member.page;

    // 1. Invite links. Off by default: the community menu keeps Copy link.
    await phone.goto(`${root}/forum`);
    // The menu is a sheet (founder mockup): with member links off, the Invite link row shares the community page address.
    const openMenu = () => phone.getByRole("button", { name: /open the community menu/ }).click();
    await openMenu();
    await expect(phone.getByRole("dialog").getByRole("button", { name: /^Invite link/ })).toBeVisible();
    await expect(phone.getByRole("dialog").getByRole("button", { name: "Reset invite link" })).toHaveCount(0);
    await phone.keyboard.press("Escape");
    // The owner turns member links on in the editor's Joining step (one switch row; saved at once).
    await owner.page.goto(`/workspaces/${tenant}/communities/${community.id}/edit`);
    await openPart(owner.page, "join");
    const invites = owner.page.locator("[data-member-invite-setting]").getByRole("switch", { name: "Member invite links" });
    await expect(invites).not.toBeChecked();
    await invites.click();
    await expect(invites).toBeChecked();
    await expect.poll(async () => ((await (await owner.page.request.get(`${api}/${community.id}`)).json()) as { memberInvitesEnabled: boolean }).memberInvitesEnabled).toBe(true);
    await audit(owner.page, "editor-invites-1440", { phone: false });
    // The member now copies their own link; the menu then shows how many joined through it, and Reset replaces it.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/forum`);
      await openMenu();
      await phone.getByRole("dialog").getByRole("button", { name: /^Invite link/ }).click();
      const sheet = phone.getByRole("dialog", { name: "Invite someone in" });
      await expect(sheet.getByRole("button", { name: "Copy invite link" })).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Reset invite link" })).toBeVisible();
      await audit(phone, `invite-menu-${width}`, { scope: "[role=dialog]" });
      await phone.keyboard.press("Escape");
    }
    await openMenu();
    await phone.getByRole("dialog").getByRole("button", { name: /^Invite link/ }).click();
    await phone.getByRole("dialog", { name: "Invite someone in" }).getByRole("button", { name: "Copy invite link" }).click();
    await expect(phone.getByText("Invite link copied")).toBeVisible();
    const first = await clipboard(phone);
    expect(first).toMatch(new RegExp(`/communities/${slug}\\?invite=m_[0-9a-f]{64}$`));
    await phone.getByRole("dialog", { name: "Invite someone in" }).getByText("0 joined").waitFor();
    await phone.getByRole("dialog", { name: "Invite someone in" }).getByRole("button", { name: "Reset invite link" }).click();
    const reset = phone.getByRole("alertdialog", { name: "Reset your invite link?" });
    await audit(phone, "invite-reset-360", { scope: "[role=alertdialog]" });
    await reset.getByRole("button", { name: "Reset link" }).click();
    await expect(phone.getByText("New invite link copied")).toBeVisible();
    const second = await clipboard(phone);
    expect(second).toMatch(/\?invite=m_[0-9a-f]{64}$/);
    expect(second).not.toBe(first);

    // 2. Calendar sync from the Events menu: a full-screen phone screen; the address shows only right after it is issued.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/events`);
    // The events views are in the community menu (founder decision, 18 Dec): Upcoming, Past, Month and Calendar sync.
    await phone.locator("[data-community-phone-header]").getByRole("button", { name: "Community menu", exact: true }).click();
    await expect(phone.getByRole("dialog").getByRole("button", { name: /^(Upcoming events|Past events|Month calendar|Calendar sync)/ })).toHaveCount(4);
    await phone.getByRole("dialog").getByRole("button", { name: /^Calendar sync/ }).click();
    await expect(phone).toHaveURL(new RegExp(`/account/preferences/calendar\\?from=${slug}$`));
    await expect(phone.getByTestId("account-phone-header")).toContainText("Calendar sync");
    for (const width of [390, 360]) { await phone.setViewportSize({ width, height: 844 }); await audit(phone, `calendar-off-${width}`); }
    await phone.getByRole("button", { name: "Get calendar link" }).click();
    const address = phone.getByRole("textbox", { name: "Private calendar link" });
    await expect(address).toHaveValue(/\/api\/feeds\/communities\/[A-Za-z0-9_-]{43}\.ics$/);
    const feed = await address.inputValue();
    await expect(phone.getByRole("link", { name: "Add to calendar" })).toHaveAttribute("href", feed.replace(/^https?:\/\//, "webcal://"));
    await phone.getByRole("button", { name: "Copy link" }).click();
    await expect(phone.getByText("Link copied")).toBeVisible();
    expect(await clipboard(phone)).toBe(feed);
    const ics = await phone.request.get(new URL(new URL(feed).pathname, origin).toString());
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    for (const width of [390, 360]) { await phone.setViewportSize({ width, height: 844 }); await audit(phone, `calendar-link-${width}`); }
    // Leaving the screen and coming back: sync is on, the address is not shown again.
    await phone.reload();
    await expect(phone.locator("[data-calendar-on]")).toHaveText("Calendar sync is on");
    await expect(phone.getByRole("textbox", { name: "Private calendar link" })).toHaveCount(0);
    await phone.locator("[data-settings-row=reset]").click();
    await phone.getByRole("alertdialog", { name: "Reset calendar link?" }).getByRole("button", { name: "Reset link" }).click();
    await expect(address).toHaveValue(/\.ics$/);
    expect(await address.inputValue()).not.toBe(feed);
    expect((await phone.request.get(new URL(new URL(feed).pathname, origin).toString())).status()).toBe(404);
    await phone.locator("[data-settings-row=off]").click();
    await audit(phone, "calendar-turn-off-390", { scope: "[role=alertdialog]" });
    await phone.getByRole("alertdialog", { name: "Turn off calendar sync?" }).getByRole("button", { name: "Turn off" }).click();
    await expect(phone.getByRole("button", { name: "Get calendar link" })).toBeVisible();
    expect(((await (await phone.request.get("/api/account/community-calendar")).json()) as { active: boolean }).active).toBe(false);
    // Settings lists it too.
    await phone.goto("/account/preferences");
    await expect(phone.getByRole("dialog", { name: "Settings", exact: true }).locator("[data-settings-row=calendar]")).toBeVisible();
    // Desktop: a Calendar sync button beside the Events heading opens the same screen.
    await owner.page.goto(`${root}/events`);
    await expect(owner.page.locator("[data-events-sync-desktop]")).toBeVisible();
    await audit(owner.page, "events-desktop-1440", { phone: false });

    // 3. Support. The member opens their one conversation from the Support segment and writes to the hosts.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/messages`);
      await segment(phone, "Support").click();
      await expect(phone.getByRole("button", { name: "Message the hosts" })).toBeVisible();
      await audit(phone, `support-member-empty-${width}`);
    }
    await phone.getByRole("button", { name: "Message the hosts" }).click();
    await expect(phone.getByRole("heading", { name: "Support", exact: true })).toBeVisible();
    await expect(phone.locator("[data-community-phone-bar]")).toBeVisible();
    await phone.getByRole("textbox", { name: "Message", exact: true }).fill("Could someone pray with me before my exam?");
    await phone.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(phone.locator("article").getByText("Could someone pray with me before my exam?")).toBeVisible();
    // Edit and delete go through the existing private-message routes (PATCH and DELETE /chat/dms/messages/[id]) for a support message too.
    await phone.getByRole("textbox", { name: "Message", exact: true }).fill("Sent by mistake");
    await phone.getByRole("button", { name: "Send message", exact: true }).click();
    const mistake = phone.locator("article").filter({ hasText: "Sent by mistake" });
    await expect(mistake).toBeVisible();
    // Founder mockup: the actions sit behind the message's ••• toggle.
    await mistake.locator("[data-cp-toggle]").click();
    await mistake.locator("[data-cp-actions]").getByRole("button", { name: "Message actions" }).click();
    await phone.getByRole("menuitem", { name: "Edit message" }).click();
    const edits = phone.waitForResponse((response) => /\/chat\/dms\/messages\/[0-9a-f-]{36}$/.test(response.url()) && response.request().method() === "PATCH");
    await phone.getByRole("textbox", { name: "Edit message" }).fill("Sent by mistake, sorry");
    await phone.getByRole("button", { name: "Save edit" }).click();
    expect((await edits).ok()).toBe(true);
    const edited = phone.locator("article").filter({ hasText: "Sent by mistake, sorry" });
    await expect(edited.getByText("Edited").filter({ visible: true })).toBeVisible();
    // Founder mockup: the actions sit behind the message's ••• toggle.
    if (await edited.locator("[data-cp-actions][data-open]").count() === 0) await edited.locator("[data-cp-toggle]").click();
    await edited.locator("[data-cp-actions]").getByRole("button", { name: "Message actions" }).click();
    await phone.getByRole("menuitem", { name: "Delete message" }).click();
    const deletes = phone.waitForResponse((response) => /\/chat\/dms\/messages\/[0-9a-f-]{36}$/.test(response.url()) && response.request().method() === "DELETE");
    await phone.getByRole("alertdialog").getByRole("button", { name: "Delete message" }).click();
    expect((await deletes).ok()).toBe(true);
    await expect(phone.locator("article").getByText("Message deleted")).toBeVisible();
    await expect(phone.locator("article").getByText("Sent by mistake, sorry")).toHaveCount(0);
    await expect(phone.getByRole("button", { name: "Conversation actions" })).toHaveCount(0);
    await expect(phone.getByRole("menuitem", { name: "Block" })).toHaveCount(0);
    for (const width of [390, 360]) { await phone.setViewportSize({ width, height: 844 }); await audit(phone, `support-member-thread-${width}`, { scope: "body" }); }

    // The owner (a host) sees the inbox with an unread badge, answers, assigns to themselves, closes and reopens.
    const host = owner.page;
    for (const width of [390, 360]) {
      await host.setViewportSize({ width, height: 844 });
      await host.goto(`${root}/messages`);
      await segment(host, "Support").click();
      const chips = host.locator("[data-support-list=host]").getByRole("navigation", { name: "Conversation status" });
      await expect(chips.getByRole("button", { name: "Open", exact: true })).toHaveAttribute("aria-pressed", "true");
      // Compact chips (founder feedback on #551): a 32px pill inside a 44px tap area, like the forum's category chips; the Chats and Support pills are the phone page pill row.
      await expect(host.getByRole("button", { name: "Back to messages" })).toBeVisible();
      for (const chip of [chips.getByRole("button", { name: "Open", exact: true })]) {
        expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await chip.evaluate((el) => { const before = getComputedStyle(el, "::before"); return el.getBoundingClientRect().height - parseFloat(before.top) - parseFloat(before.bottom); })).toBeLessThanOrEqual(34);
      }
      const row = host.locator(`[data-support-thread]`).first();
      await expect(row).toContainText("Ruth Member");
      await expect(row).toContainText("Unassigned");
      await expect(row.getByLabel("1 unread message")).toBeVisible();
      await audit(host, `support-inbox-${width}`);
    }
    await host.locator("[data-support-thread]").first().click();
    await expect(host.getByRole("heading", { name: "Ruth Member", exact: true })).toBeVisible();
    await expect(host.locator("article").getByText("Could someone pray with me before my exam?")).toBeVisible();
    await host.getByRole("textbox", { name: "Message", exact: true }).fill("Yes, we will pray with you tonight.");
    await host.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(host.locator("article").getByText("Yes, we will pray with you tonight.")).toBeVisible();
    await host.getByRole("button", { name: "Conversation actions" }).click();
    await expect(host.getByRole("menuitem", { name: "Block" })).toHaveCount(0);
    await audit(host, "support-host-menu-390", { scope: "[role=menu]" });
    await host.getByRole("menuitem", { name: "Assign to me" }).click();
    await expect(host.locator("[data-community-chrome]").getByText("Assigned to you").filter({ visible: true }).first()).toBeVisible();
    await host.getByRole("button", { name: "Conversation actions" }).click();
    // Closed from the Open list: that list drops it at its next answer, and the conversation stays.
    await acrossPolls(host, () => host.getByRole("menuitem", { name: "Close conversation" }).click());
    await expect(host.getByRole("heading", { name: "Ruth Member", exact: true })).toBeVisible();
    await expect(host.getByRole("status").filter({ hasText: "This conversation is closed." })).toBeVisible();
    await audit(host, "support-host-closed-390", { scope: "body" });
    await host.getByRole("button", { name: "Back to messages" }).click();
    await host.locator("[data-support-list=host]").getByRole("button", { name: "Closed", exact: true }).click();
    await expect(host.locator("[data-support-thread]")).toHaveCount(1);
    await host.locator("[data-support-thread]").first().click();
    await host.getByRole("button", { name: "Conversation actions" }).click();
    // The same the other way round, with what the host has typed.
    await acrossPolls(host, () => host.getByRole("menuitem", { name: "Reopen" }).click());
    await expect(host.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
    await expect(host.getByRole("heading", { name: "Ruth Member", exact: true })).toBeVisible();
    // The member sees the hosts' reply, with the host's name on it.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/messages`);
    await segment(phone, "Support").click();
    await expect(phone.locator("article").getByText("Yes, we will pray with you tonight.")).toBeVisible();
    // Desktop 1440: the list beside the conversation.
    await host.setViewportSize({ width: 1440, height: 900 });
    await host.goto(`${root}/messages`);
    await segment(host, "Support").click();
    await host.locator("[data-support-thread]").first().click();
    await expect(host.locator("article").getByText("Yes, we will pray with you tonight.")).toBeVisible();
    await audit(host, "support-host-desktop-1440", { phone: false });
    await tabWhileChanging(host);

    // A moderator has no inbox until an owner grants support access in the editor's People step; then they do, and revoking takes it away.
    await moderator.page.goto(`${root}/messages`);
    await segment(moderator.page, "Support").click();
    await expect(moderator.page.locator("[data-support-list=member]")).toBeVisible();
    await host.goto(`/workspaces/${tenant}/communities/${community.id}/edit`);
    await openPart(host, "members");
    const menuOf = (id: string) => host.locator(`[data-member-row="${id}"]`).getByRole("button", { name: /^Actions for / }).click();
    const access = host.locator(`[data-support-access="${moderatorId}"]`);
    await menuOf(memberId);
    await expect(host.getByRole("menuitem", { name: "View profile" })).toBeVisible();
    await expect(host.getByRole("menuitemcheckbox")).toHaveCount(0);
    await host.keyboard.press("Escape");
    await menuOf(moderatorId);
    await expect(access).not.toBeChecked();
    await access.click();
    await menuOf(moderatorId);
    await expect(access).toBeChecked();
    await host.keyboard.press("Escape");
    await expect.poll(async () => (await admin.query<{ on: boolean }>("select can_manage_support as on from community_memberships where community_id = $1 and user_id = $2", [community.id, moderatorId])).rows[0].on).toBe(true);
    await audit(host, "editor-support-access-1440", { phone: false });
    await moderator.page.reload();
    await segment(moderator.page, "Support").click();
    await expect(moderator.page.locator("[data-support-list=host] [data-support-thread]")).toHaveCount(1);
    await menuOf(moderatorId);
    await access.click();
    await expect.poll(async () => (await admin.query<{ on: boolean }>("select can_manage_support as on from community_memberships where community_id = $1 and user_id = $2", [community.id, moderatorId])).rows[0].on).toBe(false);
    expect(errors).toEqual([]);

    // An open conversation that is deleted goes: neither list answers for it any more.
    await host.goto(`${root}/messages`);
    await segment(host, "Support").click();
    await host.locator("[data-support-thread]").first().click();
    await expect(host.getByRole("heading", { name: "Ruth Member", exact: true })).toBeVisible();
    await admin.query("delete from community_support_threads where community_id = $1", [community.id]);
    await expect(host.getByRole("heading", { name: "Ruth Member", exact: true })).toHaveCount(0, { timeout: 60_000 });
  } finally {
    await admin.end();
    await Promise.all([owner.context.close(), member.context.close(), moderator.context.close()]);
  }
});
