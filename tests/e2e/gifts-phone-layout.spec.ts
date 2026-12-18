import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { unifiedNavOn } from "./helpers/unified-nav";

// Gifts phone layout on the unified menu (founder's People reference, 18 Dec 2026): the ••• bottom sheet with "Record gift" first, the floating +
// only when the list has items (the empty state keeps its own button), the search row with the ••• on its right, no second tab row, 44px taps.
// Synthetic data and the local test database only. Screenshots go to test-results/gifts-phone-layout/ (git-ignored), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = "test-results/gifts-phone-layout";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });

/** A full document load shows the server HTML before React hydrates; wait for the shell before clicking client controls. */
async function hydrated(page: Page) {
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
}

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}

async function audit(page: Page, name: string, mode: "light" | "dark", width: number) {
  await expect(page.locator("main [aria-busy=\"true\"]")).toHaveCount(0);
  await scheme(page, mode);
  await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png`, fullPage: width < 1024 });
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
  const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 220)}`).join(" | ")}`), `${name} ${mode} axe`).toEqual([]);
}

test("Gifts phone layout: ••• sheet with Record gift first, the floating + only with items, no second tab row, 44px taps", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Gifts phone layout ministry", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, giving = `/api${root}/giving`;

  // Desktop 1440 first: the table layout is unchanged.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/giving/gifts`);
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "Gifts", level: 1 })).toBeVisible();
  await expect(page.getByRole("table", { name: "Gifts", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Record gift" }).first()).toBeVisible();
  await expect(page.locator("[data-phone-more]")).toBeHidden();
  await audit(page, "gifts-desktop", "light", 1440);
  await audit(page, "gifts-desktop", "dark", 1440);

  // Phone 390, empty list: the ••• sheet opens with "Record gift" first; the floating + is hidden (the empty state keeps its own button).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/giving/gifts`);
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "Gifts", level: 1 })).toBeVisible();
  await expect(page.locator("[data-phone-count]")).toHaveText("0 gifts");
  // No second tab/pill row in the dock.
  await expect(page.locator("[data-phone-dock] [data-phone-pages]")).toHaveCount(0);
  await expect(page.locator("[data-phone-dock]").getByRole("navigation", { name: "Pages" })).toHaveCount(0);
  // The ••• button is on the search row, to its right.
  const more = page.locator("[data-phone-more]");
  await expect(more).toBeVisible();
  expect(await phoneListOrderProblems(page, { chips: false })).toEqual([]);
  // The floating + is hidden on the empty list; the empty state carries its own Record gift button.
  await expect(page.locator("[data-phone-fab]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record gift" }).first()).toBeVisible();
  // The ••• sheet opens with "Record gift" as the first option.
  await more.click();
  const sheet = page.locator("[data-slot=phone-sheet]");
  await expect(sheet).toBeVisible();
  const options = sheet.locator("div.flex.flex-col.items-stretch > button, div.flex.flex-col.items-stretch > a");
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText("Record gift");
  for (const mode of ["light", "dark"] as const) {
    await audit(page, "gifts-empty-sheet", mode, 390);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `gifts empty ${mode} targets under 44px`).toEqual([]);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  for (const mode of ["light", "dark"] as const) {
    await audit(page, "gifts-empty", mode, 390);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `gifts empty ${mode} targets under 44px`).toEqual([]);
  }

  // Add gifts by API: the floating + appears, the ••• sheet still has Record gift first.
  for (const gift of [
    { amountCents: "5000", currency: "USD", giftDate: "2026-12-01", fundName: "Building fund", methodLabel: "Bank transfer" },
    { amountCents: "2500", currency: "EUR", giftDate: "2026-12-02", methodLabel: "Cash" },
  ]) {
    expect((await post(page, `${giving}/gifts`, { ...gift, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  }
  await page.goto(`${root}/giving/gifts`);
  await hydrated(page);
  await expect(page.locator("[data-phone-count]")).toHaveText("2 gifts");
  await expect(page.locator("[data-phone-fab]")).toBeVisible();
  await expect(page.locator("[data-phone-rows] li")).toHaveCount(2);
  await more.click();
  await expect(sheet).toBeVisible();
  await expect(options.first()).toContainText("Record gift");
  await page.keyboard.press("Escape");
  for (const mode of ["light", "dark"] as const) {
    await audit(page, "gifts-filled", mode, 390);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `gifts filled ${mode} targets under 44px`).toEqual([]);
  }
  expect(errors).toEqual([]);
});
