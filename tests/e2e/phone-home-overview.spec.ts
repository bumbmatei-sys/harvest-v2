import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M3 (4 Dec 2026): the ministry Home › Overview on phones, from the founder's prototype and the approved kit items (kpi-card1,
// avatar5, dashboard-dropdown2, list-block30). The default phone layout. Synthetic data and the local test database only.
// Screenshots go to HOME_SHOTS (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.HOME_SHOTS ?? "audit-shots";

const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) =>
  page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

test("phone Home overview: communities, figures, notifications and today's focus, light and dark with axe", async ({ page, browser }) => {
  test.setTimeout(600_000);
  // Today's events must stay today while the test runs: in the last 10 minutes before 00:00 UTC there is no room for them.
  test.skip(new Date().setUTCHours(24, 0, 0, 0) - Date.now() < 10 * 60_000, "too close to midnight UTC for events that stay today");
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true); // the greeting uses the profile's first name
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  for (const [name, slug] of [["Harvest", "harvest"], ["Prayer Room", "prayer-room"], ["Discipleship", "discipleship"]]) {
    expect((await post(page, `${api}/communities`, { name, slug: `${slug}-${randomUUID().slice(0, 6)}` })).ok()).toBe(true);
  }
  const fund = await (await post(page, `${api}/fundraising`, { title: "Synthetic general fund", goalCents: "100000", currency: "EUR" }, { "idempotency-key": randomUUID() })).json();
  for (const [n, amount] of [[1, "10000"], [2, "15000"], [3, "25000"], [4, null], [5, null]] as const) {
    const person = await (await post(page, `${api}/contacts`, { name: `Synthetic Supporter ${n}`, email: `home-${n}-${randomUUID().slice(0, 6)}@example.invalid` })).json();
    if (amount) expect((await post(page, `${api}/fundraising/${fund.id}/gifts`, { amountCents: amount, giftDate: "2026-11-20", contactId: person.id, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  }
  const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0].id;
  expect((await post(page, `${api}/crm/tasks`, { title: "Prepare Sunday update", assigneeUserId: me, dueAt: ago(5) })).status()).toBe(201);
  expect((await post(page, `${api}/crm/tasks`, { title: "Call the new family", assigneeUserId: me, dueAt: ago(26 * 60) })).status()).toBe(201);

  // Today's focus lists events dated today (UTC, the ministry's zone) that have not started yet. Seeding at now + 20 and 45 minutes crossed midnight late in the day,
  // and fixed clock times pass during it, so the two events sit a third and two thirds of the way through what is left of today: always today, always upcoming, in this order.
  const startOfNextDay = new Date().setUTCHours(24, 0, 0, 0), left = startOfNextDay - Date.now();
  for (const [title, share] of [["Prayer gathering", 1 / 3], ["Team planning", 2 / 3]] as const) {
    const id = randomUUID(), start = Date.now() + Math.max(Math.floor(left * share), 5 * 60_000); // never sooner than 5 minutes from now
    expect((await page.request.put(`${api}/events/${id}`, { headers: { origin }, data: { version: 0, title, description: "", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null, startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() } })).ok()).toBe(true);
    expect((await page.request.patch(`${api}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  }
  // The Home tab opens its first section, Overview, on the Dashboard page.
  await page.goto(`${root}/crm/people`);
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/home$`));
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(unifiedNavOn ? ["Today", "Calendar", "Activity"] : ["Overview", "Office", "Ministry"]);
  await expect(sections.getByRole("link", { name: unifiedNavOn ? "Today" : "Overview" })).toHaveAttribute("aria-current", "page");
  // The page pill row is gone with the unified menu: Today is the section itself.
  if (!unifiedNavOn) await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");

  // The prototype's order: communities, figures, notifications, today's focus.
  const main = page.locator("main");
  if (unifiedNavOn) await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Needs attention", "Today’s schedule", "My tasks", "Ministry analytics", "Your communities", "Quick actions"]);
  else {
    // The earlier Home is restored exactly: its own block order, one focus list, no greeting and no schedule block.
    await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Your communities", "Quick actions", "Ministry analytics", "Notifications", "Today’s focus"]);
    await expect(main.locator("[data-home-greeting]")).toHaveCount(0);
    await expect(main.locator("#home-schedule")).toHaveCount(0);
  }
  await expect(main.locator("[data-home-communities] a > span:last-child")).toHaveText(["Harvest", "Prayer Room", "Discipleship"]);
  await expect(main.locator('[data-home-figure="contacts"]')).toContainText("5");
  await expect(main.locator('[data-home-figure="giving"]')).toContainText("€500");
  await expect(main.locator('[data-home-figure="giving"]')).toContainText("3 recorded gifts");
  const focusRows = main.locator("[data-home-focus] li");
  await expect(focusRows).toHaveCount(4);
  for (const [title, meta] of [["Call the new family", /Overdue/], ["Prepare Sunday update", /Overdue/], ["Prayer gathering", /Event/], ["Team planning", /Event/]] as const) await expect(focusRows.filter({ hasText: title })).toContainText(meta);
  await expect(main.locator("[data-home-notifications] [data-unread]").first()).toBeVisible(); // a notice row is unread (its dot is drawn only on the earlier phone menu)

  // Every link and button on the page is a 44px target (the See all links reach it through an invisible extension).
  for (const target of await main.locator("a, button").all()) {
    // Centre each target first, so the floating dock never covers what is measured.
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await target.boundingBox();
    if (!box) continue;
    const hit = await target.evaluate((el, y) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2;
      return [y - 21, y + 21].every((at) => { const found = document.elementFromPoint(x, at); return !!found && (found === el || el.contains(found)); }); }, box.y + box.height / 2);
    expect(hit || box.height >= 44, `${await target.textContent()} tap target ${await target.getAttribute("href")} ${JSON.stringify(box)}`).toBe(true);
  }

  await main.evaluate((el) => el.scrollTo(0, 0));
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll("*").forEach((el) => { if (el.scrollTop > 0) el.scrollTop = 0; }); });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${mode} overflow`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/home-overview-390-${mode}.png` });
    await page.screenshot({ path: `${dir}/home-overview-390-${mode}-full.png`, fullPage: true });
  }

  // Same scale as the prototype shots (398 × 804 at 2x, dark) for the side-by-side.
  const twin = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 398, height: 804 }, deviceScaleFactor: 2, colorScheme: "dark", reducedMotion: "reduce" });
  const phone = await twin.newPage();
  await phone.goto(`${root}/home`);
  await expect(phone.locator("[data-home-focus]").first()).toBeVisible();
  await scheme(phone, "dark");
  await phone.screenshot({ path: `${dir}/home-overview-398x2-dark.png` });
  await twin.close();

  // Mark all as read clears the dots through the existing notification endpoint, and stays cleared after a reload.
  await scheme(page, "light");
  if (unifiedNavOn) {
    // The reference has no Mark all row: each notice opens a sheet with Open and Mark as read.
    for (let left = await main.locator("[data-home-notifications] [data-unread-dot]").count(); left > 0; left--) {
      await main.locator("[data-home-notifications] [data-unread] ").first().click();
      await page.getByRole("button", { name: "Mark as read" }).click();
      await expect(main.locator("[data-home-notifications] [data-unread-dot]")).toHaveCount(left - 1);
    }
  } else {
    await main.getByRole("button", { name: "Mark all as read" }).click();
    await expect(main.locator("[data-unread-dot]")).toHaveCount(0);
    await expect(main.getByRole("button", { name: "All caught up" })).toBeDisabled();
  }
  await page.reload();
  await expect(main.locator("[data-unread-dot]")).toHaveCount(0);
  expect(errors).toEqual([]);
});
