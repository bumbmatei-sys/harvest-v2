import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U04 gaps on the personal app: a due reminder in Activity, the Activity entry on desktop, a note written from an event with its link back, and one
// Library tile that opens the courses or the resources. Synthetic data only; pictures go to U04_SHOTS (outside the repo), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U04_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string) {
  for (const [width, mode] of [[390, "light"], [390, "dark"], [1440, "light"]] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/u04-${name}-${width}-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("reminder in Activity, note from an event, and one Library tile", async ({ page }) => {
  test.setTimeout(500_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/communities`, slug = `u04-${randomUUID().slice(0, 8)}`;
  const community = await (await page.request.post(api, { headers: { origin }, data: { name: "Young adults", slug } })).json() as { id: string; version: number };
  const published = await page.request.post(`${api}/${community.id}/publish`, { headers: { origin }, data: { version: community.version, published: true } });
  expect(published.ok(), await published.text()).toBe(true);
  const eventId = randomUUID(), events = `/api/workspaces/${tenant}/events/${eventId}`, start = Date.now() + 30 * 60_000;
  expect((await page.request.put(events, { headers: { origin }, data: { version: 0, title: "Soon supper", description: "", timeZone: "UTC", capacity: null, reminderMinutes: 60, joinUrl: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(events, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  expect((await page.request.put(`${events}/communities/${community.id}`, { headers: { origin }, data: {} })).ok()).toBe(true);
  expect((await page.request.put(`${events}/rsvp`, { headers: { origin }, data: { state: "going", expectedVersion: 0 } })).ok()).toBe(true);

  // An event of the ministry in no community and with no public page: its owner sees it, with no answer button (the community route would refuse).
  const lone = randomUUID(), loneUrl = `/api/workspaces/${tenant}/events/${lone}`;
  expect((await page.request.put(loneUrl, { headers: { origin }, data: { version: 0, title: "Elders meeting", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start + 7_200_000).toISOString(), endsAt: new Date(start + 9_000_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(loneUrl, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  await page.goto("/account/events");
  const list = page.locator("[data-personal-events]");
  await list.getByRole("button", { name: /Elders meeting/ }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: /RSVP|Going/ })).toHaveCount(0);
  await drawer.getByRole("button", { name: /Close/ }).click();
  // The one in a community changes its answer from the list and back.
  await list.getByRole("button", { name: /Soon supper/ }).click();
  await drawer.getByRole("button", { name: "Going", exact: true }).click();
  await expect(drawer.getByRole("button", { name: "RSVP", exact: true })).toBeVisible();
  await drawer.getByRole("button", { name: "RSVP", exact: true }).click();
  await expect(drawer.getByRole("button", { name: "Going", exact: true })).toBeVisible();
  await audit(page, "event-drawer");
  await page.goto("/account/activity");
  const reminder = page.locator("[data-activity-row=eventReminder]");
  await expect(reminder).toContainText("Soon supper");
  await expect(reminder).toContainText("Reminder");
  await audit(page, "activity");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("navigation", { name: "Harvest" }).getByRole("link", { name: "Activity" })).toHaveAttribute("aria-current", "page");

  // Its event page offers no answer either.
  await page.goto(`/communities/${slug}/events/${lone}`);
  await expect(page.getByRole("heading", { name: "Elders meeting" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Going|Not going|RSVP)$/ })).toHaveCount(0);

  await page.goto(`/communities/${slug}/events/${eventId}`);
  await expect(page.getByRole("group", { name: "Your response" })).toBeVisible();
  await page.locator("[data-event-note]").click();
  const back = page.locator("[data-note-source]");
  await expect(back).toHaveText("Soon supper");
  await expect(back).toHaveAttribute("href", `/communities/${slug}/events/${eventId}`);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Soon supper");
  await expect(async () => {
    await page.locator("[data-note-editor] [contenteditable=true]").first().fill("Bring the bread");
    await expect(page.locator("[data-note-status]")).toHaveAttribute("data-note-status", "saved", { timeout: 5_000 });
  }).toPass();
  await page.reload();
  await expect(page.locator("[data-note-source]")).toHaveAttribute("href", `/communities/${slug}/events/${eventId}`);
  await audit(page, "note");

  await page.goto("/account/library");
  await expect(page).toHaveURL(/\/account\/resources$/);
  // Each Library page names the other in its menu.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("link", { name: "Courses" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/account\/learning$/);
  await audit(page, "library");
});
