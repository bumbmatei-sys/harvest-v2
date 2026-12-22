import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Ministry Events on unified phone: search pill, Upcoming / Drafts / Past chips,
// clean flat list rows with Events app tile, title, date/time metadata, status badge when relevant,
// and chevron linking to the existing event detail screen; view switches and New event behind •••.
// Synthetic events only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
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

test("Events on unified phone: rows with tile, search, chips, views behind •••; desktop unchanged", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const hour = 3_600_000, day = 86_400_000, now = Date.now();
  const createEvent = async (title: string, start: number, publish: boolean) => {
    const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`;
    expect((await page.request.put(url, {
      headers: { origin },
      data: {
        version: 0, title, description: "", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null,
        startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * hour).toISOString(),
      },
    })).ok()).toBe(true);
    if (publish) expect((await page.request.patch(url, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    return id;
  };

  const pastId = await createEvent("Harvest supper", now + 2 * day, true);
  await createEvent("Sunday gathering", now + 3 * day, true);
  await createEvent("Youth night", now + 5 * day, false);
  const oldId = await createEvent("Easter picnic", now + 4 * day, true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query("update events set starts_at = now() - interval '9 days', ends_at = now() - interval '9 days' + interval '2 hours' where id = $1", [pastId]);
    // Older than the latest 99 days, with an empty window between: only "Load older" reaches it.
    await admin.query("update events set starts_at = now() - interval '250 days', ends_at = now() - interval '250 days' + interval '2 hours' where id = $1", [oldId]);
  } finally {
    await admin.end();
  }

  await page.goto(`/workspaces/${tenant}/events`);
  const main = page.locator("main");
  const rows = main.locator("[data-events-phone-rows] [data-event-row]");
  // All: what is coming, then drafts, then the past.
  await expect(rows).toHaveText([/Sunday gathering/, /Youth night/, /Harvest supper/]);
  await expect(main.locator('[data-event-row="Sunday gathering"]')).toBeVisible();
  await expect(main.locator('[data-event-row="Youth night"]')).toContainText("Draft");
  await expect(main.locator("[data-phone-count]")).toHaveText("3 events");
  await expect(main.getByRole("navigation", { name: "Event view" })).toBeHidden();

  const chips = main.getByRole("navigation", { name: "Show events" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Recent"]);
  await audit(page, "events");

  await main.getByRole("searchbox", { name: "Search events" }).fill("youth");
  await expect(rows).toHaveCount(1);
  await expect(main.locator("[data-phone-count]")).toHaveText("1 event");
  await main.getByRole("searchbox", { name: "Search events" }).fill("");

  // Upcoming / Drafts / Past are filters in •••; the picked one shows as a chip and All clears it.
  const pick = async (name: string) => { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("link", { name }).click(); await expect(page.getByRole("dialog")).toBeHidden(); };
  await pick("Upcoming");
  await expect(rows).toHaveCount(2);
  await pick("Drafts");
  await expect(page).toHaveURL(/filter=drafts/);
  await expect(rows).toHaveCount(1);
  await expect(main.locator('[data-event-row="Youth night"]')).toBeVisible();

  await expect(chips.getByRole("button", { name: "Drafts" })).toHaveAttribute("aria-pressed", "true");
  await pick("Past");
  await expect(page).toHaveURL(/filter=past/);
  await expect(rows).toHaveCount(1);
  await expect(main.locator('[data-event-row="Harvest supper"]')).toBeVisible();
  await audit(page, "events-past");

  await main.locator("[data-phone-more]").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "New event" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Month" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Older past events are loaded on request, and the button goes once there is nothing further.
  await main.locator("[data-events-older]").click();
  await expect(page).toHaveURL(/older=2/);
  await expect(rows).toHaveText([/Harvest supper/, /Easter picnic/]);
  await expect(main.locator("[data-events-older]")).toHaveCount(0);

  // Row links to existing event detail screen.
  await main.locator('[data-event-row="Harvest supper"]').getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/events/${pastId}$`));

  // Duplicate opens a new event with the same details and a new date.
  await page.getByRole("button", { name: "Event actions" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page).toHaveURL(new RegExp(`/events/new\\?from=${pastId}$`));
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Harvest supper");

  // A draft that was never published can be deleted from its menu.
  await page.goto(`/workspaces/${tenant}/events?filter=drafts`);
  await expect(main.locator("[data-events-phone-rows]")).toBeVisible();
  await main.locator('[data-event-row="Youth night"]').getByRole("link").click();
  await page.getByRole("button", { name: "Event actions" }).click();
  await page.getByRole("menuitem", { name: "Delete draft" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete draft" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/events$`));
  await expect(main.locator('[data-event-row="Youth night"]')).toHaveCount(0);

  // Desktop stays unchanged.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/events`);
  await expect(main.locator("[data-events-phone-rows]")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Event view" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New event" })).toBeVisible();
});
