import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Social planner/posts list on unified phone (`title · search · chips · list · •••`):
// flat divided rows with AppTile, StatusBadge, relative timestamp, platform marks; search; All / Scheduled / Drafts / Sent chips;
// New post, Posting times, Calendar, Accounts, Analytics, and schedule switcher behind •••.
// Synthetic data only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", timezoneId: "UTC" });
test.skip(!unifiedNavOn, "the unified phone tool list pattern ships with the unified menu");

const dir = process.env.R4_SHOTS ?? "audit-shots";
const credential = "harvest-test-credential";
const releaseAfter = releaseSocialConnectionsAfterEach();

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

test("Social posts list on unified phone: search, chips, flat rows, actions behind •••", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`;

  const connRes = await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential, accountRef: "test-twitter" } });
  expect(connRes.status()).toBe(201);
  const connectionId = (await connRes.json()).connection.id as string;

  expect((await page.request.post(`${api}/schedules`, { headers: { origin }, data: { name: "Ministry schedule", timezone: "UTC", slots: [1, 3, 5].map((weekday) => ({ day: weekday, time: "09:00" })) } })).status()).toBe(201);

  const createDraft = async (content: string) => {
    const res = await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, connectionIds: [connectionId] } });
    expect(res.status()).toBe(201);
    return (await res.json()).draft as { id: string; version: number };
  };

  await createDraft("Prayer night reminder, still a draft.");
  const scheduledDraft = await createDraft("Sunday welcome invitation at 10 AM.");
  const futureIso = new Date(Date.now() + 2 * 86_400_000).toISOString();
  expect((await page.request.patch(`${api}/drafts/${scheduledDraft.id}`, {
    headers: { origin },
    data: { action: "schedule", version: scheduledDraft.version, target: { kind: "time", scheduledFor: futureIso, timezone: "UTC" } },
  })).status()).toBe(200);

  await page.goto(`/workspaces/${tenant}/social/planner?view=queue`);
  const main = page.locator("main");
  await expect(main.getByTestId("phone-queue")).toBeVisible();
  await expect(main.locator("[data-phone-rows] > [role=listitem]")).toHaveCount(2);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 posts");

  // The queue loads once and then stays quiet: its date range must not change on every render, or it refetches for ever.
  let requests = 0;
  const count = (request: import("@playwright/test").Request) => { if (request.url().includes("/social/planner?")) requests += 1; };
  await page.waitForTimeout(1_500);
  page.on("request", count);
  await page.waitForTimeout(2_000);
  page.off("request", count);
  expect(requests).toBe(0);

  const chips = main.getByRole("navigation", { name: "Show posts" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Recent"]);

  await audit(page, "social");
  await expectToolScreen(page, "Social");

  // The state filter sits behind •••, shows as a chip while it is on, and that chip clears it.
  const filterBy = async (name: string) => { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: `Filter: ${name}` }).click(); };
  await filterBy("Scheduled");
  await expect(main.locator("[data-phone-rows] > [role=listitem]")).toHaveCount(1);
  await expect(main.getByText("Sunday welcome invitation at 10 AM.")).toBeVisible();
  await chips.getByTestId("tool-filter").click();
  await filterBy("Drafts");
  await expect(main.locator("[data-phone-rows] > [role=listitem]")).toHaveCount(1);
  await expect(main.getByText("Prayer night reminder, still a draft.")).toBeVisible();
  await chips.getByTestId("tool-filter").click();
  await filterBy("Sent");
  await expect(main.locator("[data-phone-rows] > [role=listitem]")).toHaveCount(0);
  await chips.getByTestId("tool-filter").click();
  await chips.getByRole("button", { name: "Recent" }).click();
  await expect(main.locator("[data-phone-rows] > [role=listitem]")).toHaveCount(2);
  await chips.getByRole("button", { name: "All" }).click();

  const search = main.getByRole("searchbox", { name: "Search social…" });
  await search.fill("Sunday");
  await expect(main.locator("[data-phone-count]")).toHaveText("1 post");
  await expect(main.getByText("Sunday welcome invitation at 10 AM.")).toBeVisible();
  await search.fill("");

  await main.locator("[data-phone-more]").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "New post" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Posting times" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Calendar" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Social accounts" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Analytics" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Opening a scheduled post opens the existing post dialog.
  await main.getByRole("button", { name: /Sunday welcome invitation/ }).click();
  await expect(page.getByTestId("post-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
});
