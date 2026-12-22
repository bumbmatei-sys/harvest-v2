import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Giving tool lists (Fundraising, Recurring gifts) on unified phone:
// flat ItemGroup rows with rose AppTile, StatusBadge, search, chips, count, •••, and separate currencies (never summed across currencies).
// Synthetic data only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => {
    const root = document.documentElement;
    root.dataset.theme = value;
    root.classList.toggle("dark", value === "dark");
  }, mode);
  await settleForAxe(page);
}

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Giving tool lists on unified phone: Fundraising and Recurring flat rows, chips, •••, currency separation", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const created = await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Ministry", audience: "church" },
  });
  const { tenantId } = (await created.json()) as { tenantId: string };
  const api = `/api/workspaces/${tenantId}`;
  const root = `/workspaces/${tenantId}`;

  // Seed two synthetic fundraisers in separate currencies (EUR and USD).
  const fundEur = (await (await page.request.post(`${api}/fundraising`, {
    headers: { origin, "idempotency-key": randomUUID() },
    data: { title: "Winter warmth", summary: "Support local families this winter.", goalCents: "500000", currency: "EUR" },
  })).json()) as { id: string };
  const fundUsd = (await (await page.request.post(`${api}/fundraising`, {
    headers: { origin, "idempotency-key": randomUUID() },
    data: { title: "Community pantry", goalCents: "300000", currency: "USD" },
  })).json()) as { id: string };
  expect(fundEur.id).toBeTruthy();
  expect(fundUsd.id).toBeTruthy();

  // Seed a synthetic contact and two recurring pledges in separate currencies.
  const personRes = await page.request.post(`${api}/contacts`, {
    headers: { origin, "idempotency-key": randomUUID() },
    data: { name: "Elena Vasile", email: `elena-${randomUUID().slice(0, 6)}@example.invalid` },
  });
  expect(personRes.ok()).toBe(true);
  const person = (await personRes.json()) as { id: string };
  expect((await page.request.post(`${api}/giving/recurrences`, {
    headers: { origin, "idempotency-key": randomUUID() },
    data: { contactId: person.id, amountCents: "2500", currency: "EUR", frequency: "monthly", startsOn: "2026-10-01" },
  })).ok()).toBe(true);
  expect((await page.request.post(`${api}/giving/recurrences`, {
    headers: { origin, "idempotency-key": randomUUID() },
    data: { supporterName: "Partner Group", amountCents: "5000", currency: "USD", frequency: "monthly", startsOn: "2026-10-01" },
  })).ok()).toBe(true);

  // Fundraising list on unified phone.
  await page.goto(`${root}/giving/fundraising`);
  const main = page.locator("main");
  const fundList = main.locator("[data-fundraising-phone-rows]");
  await expect(fundList).toBeVisible();
  await expect(fundList.getByRole("listitem")).toHaveCount(2);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 fundraisers");
  await expect(fundList.locator(`[data-fundraising-row="${fundEur.id}"]`)).toContainText("Winter warmth");
  await expect(fundList.locator(`[data-fundraising-row="${fundUsd.id}"]`)).toContainText("Community pantry");
  // The goal stays on the row, with what has been raised.
  await expect(fundList.locator(`[data-fundraising-row="${fundEur.id}"]`)).toContainText("€0.00 of €5,000.00");
  await expect(fundList.locator(`[data-fundraising-row="${fundUsd.id}"]`)).toContainText("$0.00 of $3,000.00");
  await audit(page, "giving-fundraising");

  // All / Recent chips; the status filters sit in •••, and a picked one shows as a chip that clears it.
  const fundChips = main.getByRole("navigation", { name: "Filter by status" });
  await expect(fundChips.getByRole("button")).toHaveText(["All", "Recent"]);
  await fundChips.getByRole("button", { name: "Recent" }).click();
  await expect(fundList.getByRole("listitem").first()).toContainText("Community pantry");
  await fundChips.getByRole("button", { name: "All" }).click();
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Closed" }).click();
  await expect(fundList).toBeHidden();
  await fundChips.getByRole("button", { name: "Closed" }).click();
  await expect(fundList.getByRole("listitem")).toHaveCount(2);

  // Search and status chip filtering.
  await main.getByRole("searchbox").fill("Winter");
  await expect(fundList.getByRole("listitem")).toHaveCount(1);
  await main.getByRole("searchbox").fill("");
  await expect(fundList.getByRole("listitem")).toHaveCount(2);

  await main.locator("[data-phone-more]").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // Recurring gifts list on unified phone.
  await page.goto(`${root}/giving/recurring`);
  const recList = main.locator("[data-recurring-phone-rows]");
  await expect(recList).toBeVisible();
  await expect(recList.getByRole("listitem")).toHaveCount(2);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 recurring givers");
  await expect(main.locator("[data-recurring-expected]")).toBeVisible();
  await audit(page, "giving-recurring");

  // Skip one date: it leaves "not recorded yet" and stays in the history with the name of who skipped it.
  const expectedRows = main.locator("[data-expected-row]");
  const before = await expectedRows.count();
  await expectedRows.first().getByRole("button", { name: /^More for / }).click();
  await page.getByRole("menuitem", { name: "Skip this date" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Skip this date" }).click();
  await expect(expectedRows).toHaveCount(before - 1);
  await expect(main.locator("[data-skipped-row]")).toHaveCount(1);
  await expect(main.locator("[data-recurring-skipped]")).toContainText("skipped by");

  // Change the amount: the past dates keep the old one, the new one starts at the next due date.
  await recList.getByRole("button", { name: "Actions for Partner Group" }).click();
  await page.getByRole("menuitem", { name: "Change amount" }).click();
  const terms = page.getByRole("dialog", { name: "Change amount" });
  await terms.getByLabel("Amount").fill("75");
  await terms.getByRole("button", { name: "Save" }).click();
  await expect(terms).toBeHidden();
  await expect(recList).toContainText("$75.00");
  await audit(page, "giving-recurring-skipped");

  // The status filters sit in •••; All clears the picked one.
  const chips = main.getByRole("navigation", { name: "Status" });
  // Only one choice until a filter is picked, so no chip row.
  await expect(chips).toHaveCount(0);
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Ended" }).click();
  await expect(recList).toBeHidden();
  await chips.getByRole("button", { name: "All" }).click();
  await expect(recList.getByRole("listitem")).toHaveCount(2);
});
