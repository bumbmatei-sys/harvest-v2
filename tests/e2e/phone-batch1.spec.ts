import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { tapAdd, unifiedNavOn } from "./helpers/unified-nav";

// Phone batch 1 (founder approval, 10 Dec 2026): the phone header bell with its unread dot and full-screen notifications, Giving on phones (M4c:
// Fundraising cards and the fundraiser detail, Ways to give, Recurring gifts) and the phone list header (PhoneListHead) on Communities, Docs, Files and
// Auto-DM. 360 and 390 phone and 1440 desktop (desktop unchanged), light and dark, axe, 44px taps and no sideways scroll. Synthetic data only
// (example.invalid). Screenshots go to PHONE_BATCH1_SHOTS (default under test-results); never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.PHONE_BATCH1_SHOTS ?? "test-results/phone-batch1-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const releaseAfter = releaseSocialConnectionsAfterEach();
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
const hydrated = (page: Page) => page.waitForFunction(() => { const el = document.querySelector("[data-shell-header] button"); return !!el && Object.keys(el).some((key) => key.startsWith("__reactProps")); });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** Both schemes at the given widths: no sideways scroll, 44px taps (phones), axe, a screenshot. `scope` limits the tap check (a full-screen sheet). */
async function audit(page: Page, name: string, widths: readonly number[], scope = "[data-shell-content]") {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await settleForAxe(page);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
      if (width < 1024) expect.soft(await smallTouchTargets(page, { scope }), `${name} ${width} ${mode} targets under 44px`).toEqual([]);
      const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
      await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
    }
  }
  await scheme(page, "light");
}
const box = async (locator: Locator) => (await locator.boundingBox())!;
async function setup(page: Page) {
  await signIn(page, `phone-batch1-${randomUUID().slice(0, 8)}@example.invalid`);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  return { tenant, root: `/workspaces/${tenant}`, api: `/api/workspaces/${tenant}` };
}

test("phone header bell: between the section pills and search, unread dot, full-screen notifications; desktop unchanged", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { root, api } = await setup(page);
  const members = (await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()).members as { id: string }[];
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  expect((await post(page, `${api}/crm/tasks`, { title: "Synthetic call about the tent", assigneeUserId: members[0].id, dueAt: ago(0.2) })).status()).toBe(201);
  expect((await post(page, `${api}/crm/tasks`, { title: "Synthetic send the welcome pack", assigneeUserId: members[0].id, dueAt: ago(6) })).status()).toBe(201);

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${root}/crm/people`);
    await hydrated(page);
    const header = page.locator("[data-shell-header]"), bell = header.locator("[data-phone-notifications]");
    await expect(bell).toBeVisible();
    await expect(bell).toHaveAccessibleName(/^Notifications, \d+ unread$/);
    // Right side of the header, between the section pills and the search; a 44px circle target with an 18px icon (fits PR #489's 44px pill bar).
    // With the unified menu the header is one row (profile, destination title, bell, search) and the pills sit on their own row below it.
    const pills = await box(header.locator(unifiedNavOn ? "[data-phone-destination]" : "[data-phone-sections]")), bellBox = await box(bell), search = await box(header.locator("[data-phone-search]"));
    expect(bellBox.x).toBeGreaterThanOrEqual(pills.x + (unifiedNavOn ? 0 : pills.width) - 0.5);
    if (unifiedNavOn) expect((await box(header.locator("[data-phone-sections]"))).y).toBeGreaterThanOrEqual(bellBox.y + bellBox.height - 0.5);
    expect(bellBox.x + bellBox.width).toBeLessThanOrEqual(search.x + 0.5);
    expect(search.x + search.width).toBeLessThanOrEqual(width);
    expect([bellBox.width, bellBox.height]).toEqual([44, 44]);
    expect((await box(bell.locator("svg").first())).width).toBe(unifiedNavOn ? 21 : 18);
    expect(Math.abs(bellBox.y + bellBox.height / 2 - (search.y + search.height / 2))).toBeLessThan(1);
    await expect(bell.locator('[data-slot="indicator-capsule"]')).toBeVisible();
    expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `header fits at ${width}`).toBe(true);
    // Every section name shows whole beside the bell, on the CRM tab and on Home's longest names (Overview, Office, Ministry).
    for (const path of ["crm/people", "docs"]) {
      if (path !== "crm/people") await page.goto(`${root}/${path}`);
      for (const pill of await header.locator("[data-phone-sections] a > span").all()) expect(await pill.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${path} ${await pill.textContent()} at ${width}`).toBe(true);
    }
    await page.goto(`${root}/crm/people`);
    // The section pill names the sections and the page title stays hidden.
    await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(unifiedNavOn ? ["People", "Projects", "Communities", "Connections"] : ["CRM", "Connect", "Giving"]);
    expect(await page.locator("main h1").first().evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(1);
  }
  await audit(page, "bell-header", [360, 390]);

  // The bell opens the notifications full screen: All and Unread, the unread line with Mark all as read, the rows.
  await page.setViewportSize({ width: 390, height: 844 });
  const bell = page.locator("[data-shell-header] [data-phone-notifications]");
  await bell.click();
  const full = page.locator("[data-phone-notifications-page]");
  await expect(full).toBeVisible();
  expect((await box(full)).width).toBe(390);
  await expect(full.getByTestId("phone-detail-header")).toContainText("Notifications");
  await expect(full.getByText("Synthetic call about the tent")).toBeVisible();
  await expect(full.locator("[data-overdue-link]")).toBeVisible();
  await expect(full.locator("[data-phone-count]")).toHaveText(/\d+ unread/);
  await full.getByRole("button", { name: /^Unread/ }).click();
  await expect(full.locator("[data-notification-rows] li").first()).toBeVisible();
  // The reminder switches are compact controls in the settings menu.
  await full.getByRole("button", { name: "Notification settings" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Task due" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await audit(page, "bell-notifications", [390, 360], "[data-phone-notifications-page]");
  await full.getByRole("button", { name: "Mark all as read" }).click();
  await expect(full.locator("[data-phone-count]")).toHaveText("No unread notifications");
  await expect(full.getByRole("status")).toContainText("You're all caught up.");
  await full.getByRole("button", { name: "All", exact: true }).click();
  await expect(full.getByText("Synthetic call about the tent")).toBeVisible();
  await full.getByRole("button", { name: "Back" }).click();
  await expect(full).toBeHidden();
  await expect(bell).toHaveAccessibleName("Notifications");
  await expect(bell.locator('[data-slot="indicator-capsule"]')).toHaveCount(0);

  // A row opens the place it names (the member's tasks).
  await bell.click();
  await full.getByText("Synthetic call about the tent").click();
  await expect(page).toHaveURL(/\/crm\/tasks\?assignee=me&status=all$/);

  // Desktop is unchanged: no phone bell, the desktop bell in the header.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/crm/people`);
  await expect(page.locator("[data-phone-notifications]")).toBeHidden();
  await expect(page.locator("[data-shell-header]").getByRole("button", { name: /^Notifications/ })).toBeVisible();
  await audit(page, "bell-desktop", [1440]);
  expect(errors).toEqual([]);
});

test("giving on phones: Fundraising cards and detail, Ways to give and Recurring gifts under the phone list header; desktop unchanged", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { tenant, root, api } = await setup(page);
  const fund = await (await post(page, `${api}/fundraising`, { title: "Winter warmth", summary: "Bring warmth, food and friendship to 100 families this winter.", goalCents: "500000", currency: "EUR" }, { "idempotency-key": randomUUID() })).json();
  await post(page, `${api}/fundraising`, { title: "Send the next team", goalCents: "800000", currency: "EUR" }, { "idempotency-key": randomUUID() });
  const person = await (await post(page, `${api}/contacts`, { name: "Ana Synthetic", email: `ana-${randomUUID().slice(0, 6)}@example.invalid` })).json();
  expect((await post(page, `${api}/fundraising/${fund.id}/gifts`, { amountCents: "320000", giftDate: "2026-11-20", contactId: person.id, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  for (const method of [{ kind: "paypal", label: "Give online", url: "https://paypal.me/synthetic-church" },
    { kind: "bank_transfer", label: "Bank transfer", iban: "GB82WEST12345698765432", bic: "WESTGB2L", accountHolder: "Grace Community Church" }])
    expect((await post(page, `${api}/giving/methods`, { ...method, enabled: true })).ok()).toBe(true);
  expect((await post(page, `${api}/giving/recurrences`, { contactId: person.id, amountCents: "2500", currency: "EUR", frequency: "monthly", startsOn: "2026-10-01" }, { "idempotency-key": randomUUID() })).ok()).toBe(true);

  // ---- Fundraising: search with the round add button, the status pills, the count, then the list-block22 cards.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/giving/fundraising`);
  const main = page.locator("main");
  await expect(main.locator("[data-phone-count]")).toHaveText("2 fundraisers");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  const card = main.locator(`[data-fundraiser-card="${fund.id}"]`);
  await expect(card).toContainText("Winter warmth");
  await expect(card).toContainText("€3,200.00");
  await expect(card.getByRole("progressbar")).toBeVisible();
  await main.getByRole("button", { name: "Draft", exact: true }).click();
  await expect(main.locator("[data-phone-count]")).toHaveText("2 fundraisers");
  await main.getByRole("searchbox", { name: "Search" }).fill("team");
  await expect(main.locator("[data-fundraiser-card]")).toHaveCount(1);
  await main.getByRole("searchbox", { name: "Search" }).fill("");
  await main.getByRole("button", { name: "All", exact: true }).click();
  await audit(page, "fundraising", [390, 360]);

  // The card opens the fundraiser full screen: "Fundraiser" in the header pill, Edit and the lifecycle actions in a round More menu, the cover band.
  await page.setViewportSize({ width: 390, height: 844 });
  await card.getByRole("link", { name: "Winter warmth" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/giving/fundraising/${fund.id}$`));
  await expect(page.locator("[data-phone-title]")).toHaveText("Fundraiser");
  await expect(page.locator("[data-phone-back]")).toBeVisible();
  await expect(main.locator("[data-fundraiser-cover]")).toBeVisible();
  await expect(main.getByRole("heading", { level: 1, name: "Winter warmth" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Fundraising" })).toBeHidden();
  await page.locator("[data-fundraiser-more]").click();
  await expect(page.getByRole("menuitem", { name: "Open" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(page.getByRole("dialog", { name: "Edit" }).or(page.getByRole("dialog").first())).toBeVisible();
  await page.keyboard.press("Escape");
  await audit(page, "fundraiser-detail", [390, 360], "main");

  // ---- Ways to give: Harvest's external accounts list under the phone list header.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/giving/ways-to-give`);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 ways to give · 2 shown");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.locator("[data-giving-row]")).toHaveCount(2);
  await main.getByRole("searchbox", { name: "Search ways to give" }).fill("bank");
  await expect(main.locator("[data-giving-row]")).toHaveCount(1);
  await main.getByRole("searchbox", { name: "Search ways to give" }).fill("");
  await main.getByRole("button", { name: "Hidden", exact: true }).click();
  await expect(main.getByText("No ways to give match")).toBeVisible();
  await main.getByRole("button", { name: "All", exact: true }).click();
  await audit(page, "ways-to-give", [390, 360]);

  // ---- Recurring gifts: the same header; the desktop totals and toolbar are dropped on phones.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/giving/recurring`);
  await expect(main.locator("[data-phone-count]")).toHaveText("1 recurring giver");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.locator("[data-recurring-summary]")).toBeHidden();
  await audit(page, "recurring", [390, 360]);

  // ---- Desktop is unchanged: the tables, the card headers and no phone header.
  for (const [path, title] of [["fundraising", "Fundraising"], ["ways-to-give", "Ways to give"], ["recurring", "Recurring gifts"]] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${root}/giving/${path}`);
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.locator("[data-phone-count]")).toBeHidden();
    await audit(page, `${path}-desktop`, [1440]);
  }
  await expect(page.locator("[data-recurring-summary]")).toBeVisible();
  void tenant;
  expect(errors).toEqual([]);
});

test("phone list header on Communities, Docs, Files and Auto-DM; desktop unchanged", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { tenant, root, api } = await setup(page);
  releaseAfter(tenant);
  const slug = `bible-study-${randomUUID().slice(0, 6)}`;
  expect((await post(page, `${api}/communities`, { name: "Bible Study", slug })).ok()).toBe(true);
  expect((await post(page, `${api}/docs`, { title: "Synthetic welcome notes", folderId: null })).ok()).toBe(true);
  for (const platform of ["instagram", "facebook"])
    expect((await post(page, `${api}/social/connections`, { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` })).status()).toBe(201);
  const main = page.locator("main");

  // ---- Communities: Created and Joined are pills; the round add opens the create dialog.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/communities`);
  await expect(main.locator("[data-phone-count]")).toHaveText("1 community");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.getByRole("link", { name: "Created" })).toHaveAttribute("aria-current", "page");
  await tapAdd(page, main);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("searchbox", { name: "Search communities" }).fill("zzz");
  await expect(main.locator("[data-phone-count]")).toHaveText("0 communities");
  await main.getByRole("searchbox", { name: "Search communities" }).fill("");
  await audit(page, "communities", [390, 360]);
  await page.setViewportSize({ width: 390, height: 844 });
  await main.getByRole("link", { name: "Joined" }).click();
  await expect(page).toHaveURL(/view=joined/);
  await expect(main.getByRole("link", { name: "Joined" })).toHaveAttribute("aria-current", "page");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await audit(page, "communities-joined", [390]);

  // ---- Docs: More holds Import, New folder and Sort; the round add holds the New menu; All, Starred, Archived and Trash pills.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/docs`);
  await expect(main.locator("[data-phone-count]")).toHaveText("1 doc");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await main.locator(unifiedNavOn ? "[data-phone-more]:visible" : "[data-docs-more]").click();
  await expect(page.getByRole(unifiedNavOn ? "button" : "menuitem", { name: "New folder" })).toBeVisible();
  await expect((unifiedNavOn ? page.getByRole("button", { name: "Last updated" }) : page.getByRole("menuitemradio", { name: "Last updated" }).or(page.getByRole("menuitemradio").first()))).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page).toHaveURL(/status=trash/);
  await expect(main.locator("[data-phone-count]")).toHaveText("0 docs");
  await main.getByRole("button", { name: "All", exact: true }).click();
  await expect(main.locator("[data-phone-count]")).toHaveText("1 doc");
  await audit(page, "docs", [390, 360]);

  // ---- Files: round sources and upload buttons; Recent files and All files pills.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/files`);
  await expect(main.locator("[data-phone-count]")).toHaveText("0 files");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.getByRole("button", { name: "Recent files", exact: true })).toHaveAttribute("aria-pressed", "true");
  if (unifiedNavOn) await main.getByTestId("upload-open-phone").evaluate((button) => (button as HTMLElement).click()); else await main.getByTestId("upload-open-phone").click(); // unified: the header add is hidden, the blue button runs it
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await audit(page, "files", [390, 360]);

  // ---- Auto-DM: rule search, round add, the Rules, Templates and Working hours pills.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/social/auto-dm`);
  await expect(main.locator("[data-phone-count]")).toHaveText("0 rules");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.locator("[data-list-add]")).toHaveAttribute("href", `${root}/social/auto-dm/new`);
  await main.getByRole("button", { name: "Templates", exact: true }).click();
  await expect(page).toHaveURL(/tab=templates/);
  await main.getByRole("button", { name: "Rules", exact: true }).click();
  await expect(page).not.toHaveURL(/tab=/);
  // A fresh load for the audit: after the tab's in-place address change the document title can be empty for a moment.
  await page.goto(`${root}/social/auto-dm`);
  await expect(main.locator("[data-phone-count]")).toHaveText("0 rules");
  await expect(page).toHaveTitle(/\S/);
  await audit(page, "auto-dm", [390, 360]);

  // ---- Desktop is unchanged.
  for (const path of ["communities", "docs", "files", "social/auto-dm"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${root}/${path}`);
    await expect(main.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(main.locator("[data-phone-count]")).toBeHidden();
    await audit(page, `${path.replace("/", "-")}-desktop`, [1440]);
  }
  expect(errors).toEqual([]);
});
