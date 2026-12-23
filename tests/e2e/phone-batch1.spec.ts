import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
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
async function setup(page: Page) {
  await signIn(page, `phone-batch1-${randomUUID().slice(0, 8)}@example.invalid`);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  return { tenant, root: `/workspaces/${tenant}`, api: `/api/workspaces/${tenant}` };
}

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
  const itemAttr = unifiedNavOn ? "data-fundraising-row" : "data-fundraiser-card";
  const card = main.locator(`[${itemAttr}="${fund.id}"]`);
  await expect(card).toContainText("Winter warmth");
  await expect(card).toContainText("€3,200.00");
  if (!unifiedNavOn) await expect(card.getByRole("progressbar")).toBeVisible();
  // The unified phone keeps the status filters in •••; the earlier menu has them as chips.
  const pick = async (name: string) => {
    if (!unifiedNavOn) { await main.getByRole("button", { name, exact: true }).click(); return; }
    await main.locator("[data-phone-more]").click();
    await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  };
  await pick("Draft");
  await expect(main.locator("[data-phone-count]")).toHaveText("2 fundraisers");
  await main.getByRole("searchbox", { name: "Search" }).fill("team");
  await expect(main.locator(`[${itemAttr}]`)).toHaveCount(1);
  await main.getByRole("searchbox", { name: "Search" }).fill("");
  await main.getByRole("button", { name: "All", exact: true }).click();
  await audit(page, "fundraising", [390, 360]);

  // The card opens the fundraiser full screen: "Fundraiser" in the header pill, Edit and the lifecycle actions in a round More menu, the cover band.
  await page.setViewportSize({ width: 390, height: 844 });
  await (unifiedNavOn ? card.getByRole("link").first() : card.getByRole("link", { name: "Winter warmth" })).click();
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
  await pick("Hidden");
  await expect(main.getByText("No ways to give match")).toBeVisible();
  await main.getByRole("button", { name: "All", exact: true }).click();
  await audit(page, "ways-to-give", [390, 360]);

  // ---- Recurring gifts: the same header; the desktop totals and toolbar are dropped on phones.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/giving/recurring`);
  await expect(main.locator("[data-phone-count]")).toHaveText("1 recurring giver");
  // With the unified menu a lone "All" chip is not drawn (review of #716): the row appears only once a status is picked from •••. The earlier menu keeps its chips.
  if (unifiedNavOn) await expect(main.locator('[data-phone-slot="chips"]')).toHaveCount(0);
  expect(await phoneListOrderProblems(page, { chips: !unifiedNavOn })).toEqual([]);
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
  // With the unified menu the chips are All and Recent and the two views sit behind •••; the earlier menu has the views as pills.
  if (unifiedNavOn) await expect(main.getByRole("navigation", { name: "Show" }).getByRole("button")).toHaveText(["All", "Recent"]);
  else await expect(main.getByRole("link", { name: "Created" })).toHaveAttribute("aria-current", "page");
  await tapAdd(page, main);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("searchbox", { name: "Search communities" }).fill("zzz");
  await expect(main.locator("[data-phone-count]")).toHaveText("0 communities");
  await main.getByRole("searchbox", { name: "Search communities" }).fill("");
  await audit(page, "communities", [390, 360]);
  await page.setViewportSize({ width: 390, height: 844 });
  if (unifiedNavOn) { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("link", { name: "Joined" }).click(); }
  else await main.getByRole("link", { name: "Joined" }).click();
  await expect(page).toHaveURL(/view=joined/);
  if (unifiedNavOn) await expect(main.getByTestId("tool-filter")).toHaveText("Joined");
  else await expect(main.getByRole("link", { name: "Joined" })).toHaveAttribute("aria-current", "page");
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
  if (unifiedNavOn) { await main.locator("[data-phone-more]:visible").click(); await page.getByRole("dialog").getByRole("button", { name: "Filter: Trash" }).click(); }
  else await main.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page).toHaveURL(/status=trash/);
  await expect(main.locator("[data-phone-count]")).toHaveText("0 docs");
  if (unifiedNavOn) await main.getByTestId("tool-filter").click();
  else await main.getByRole("button", { name: "All", exact: true }).click();
  await expect(main.locator("[data-phone-count]")).toHaveText("1 doc");
  await audit(page, "docs", [390, 360]);

  // ---- Files: round sources and upload buttons; Recent files and All files pills.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/files`);
  await expect(main.locator("[data-phone-count]")).toHaveText("0 files");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(main.getByRole("button", { name: unifiedNavOn ? "All" : "Recent files", exact: true })).toHaveAttribute("aria-pressed", "true");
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
