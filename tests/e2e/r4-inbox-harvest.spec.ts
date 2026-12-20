import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Inbox, the Harvest channel: the member's community private messages and unread chat channels appear in the phone Inbox list (under All, Unread and the Harvest chip),
// each opening the community's own screen, and Mark all read uses the community chat's read routes. Synthetic data only. Screenshots go to R4_SHOTS (default audit-shots/).
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots", headers = { origin };

async function person(page: Page, name: string) {
  await signIn(page, `r4h-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Inbox Harvest channel: community messages and unread channels in the list, opening and marking read", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `r4h-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const ruth = await context.newPage();
    await person(ruth, "Ruth Lane");
    expect((await ruth.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
    const state = await (await ruth.request.get(`/api/communities/${slug}/chat/state`)).json() as { channels: { id: string; name: string }[] };
    const general = state.channels.find((channel) => channel.name === "General")!.id;
    expect((await ruth.request.post(`/api/communities/${slug}/chat/channels/${general}/messages`, { headers, data: { client_id: randomUUID(), parent_id: null, body: "Good morning, everyone.", mention_ids: [] } })).ok()).toBe(true);
    const people = (await (await ruth.request.get(`/api/communities/${slug}/chat/dms/people`)).json()) as { items: { id: string; name: string }[] };
    const paul = people.items.find((item) => item.name === "Paul Grant")!;
    expect((await ruth.request.post(`/api/communities/${slug}/chat/dms`, { headers, data: { targetUserId: paul.id, body: "Looking forward to Sunday!", client_id: randomUUID() } })).ok()).toBe(true);
  } finally { await context.close(); }

  await page.goto(`/workspaces/${tenant}/social/inbox`);
  const main = page.locator("main"), chips = main.getByTestId("status-chips"), rows = main.getByTestId("row");
  // Under All the community rows sit in the same list.
  await expect(rows.filter({ hasText: "Ruth Lane" })).toContainText("Looking forward to Sunday!");
  await expect(rows.filter({ hasText: "#General" })).toContainText("1 new message in Harvest Community");
  await expect(chips.getByRole("button", { name: "Harvest" })).toBeVisible();
  await chips.getByRole("button", { name: "Harvest" }).click();
  await expect(chips.getByRole("button", { name: "Harvest" })).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByRole("heading", { name: "Harvest", level: 2 })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(main.getByTestId("unread-dot")).toHaveCount(2);
  await audit(page, "inbox-harvest");

  // A row opens the community's own screen.
  await rows.filter({ hasText: "Ruth Lane" }).click();
  await expect(page).toHaveURL(new RegExp(`/communities/${slug}/messages\\?c=`));
  await page.goBack();
  // Mark all read goes through the community chat's read routes.
  await main.getByTestId("mark-all-read").click();
  await expect(main.getByTestId("unread-dot")).toHaveCount(0);
  await expect(main.getByTestId("mark-all-read")).toBeDisabled();
  await page.reload();
  await expect(main.getByTestId("row").filter({ hasText: "Ruth Lane" })).toBeVisible();
  await expect(main.getByTestId("unread-dot")).toHaveCount(0);
});
