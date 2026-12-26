import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// Pictures of the notifications sheet with the demo ministry (synthetic), phone and desktop; written to audit-shots/ and never committed.
const read = (suffix: string) => readFileSync(`${process.env.HARVEST_E2E_MAILBOX}${suffix}`, "utf8");
test("notifications picture", async ({ page }) => {
  test.setTimeout(600_000);
  const email = await signIn(page, "notice-owner@example.test");
  const seed = spawnSync("npx", ["tsx", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], { encoding: "utf8", env: { ...process.env, ...JSON.parse(read(".crm-keys")), HARVEST_DEMO_SEED: "1", HARVEST_ENV: "test", DATABASE_URL: read(".database"), HARVEST_DEMO_ADMIN_URL: read(".admin"), HARVEST_DEMO_OWNER_EMAIL: email } });
  const tenant = JSON.parse(seed.stdout.trim().split("\n").at(-1)!).tenantId as string;
  for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/home`, { timeout: 120_000 });
    const bell = page.getByRole("button", { name: /^Notifications, \d+ unread/ }).locator("visible=true").first();
    await expect(bell).toBeVisible({ timeout: 60_000 });
    await expect(async () => { await bell.click(); await expect(page.locator("[data-phone-notifications-page] [data-notification-rows]").first()).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 60_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `audit-shots/notifications-${name}-${mode}.png` });
    // ••• opens "Notification settings": a switch per kind, the must-know ones locked on.
    await page.locator("[data-notification-settings]").click();
    const settings = page.getByRole("dialog", { name: "Notification settings" });
    await expect(settings.getByRole("switch", { name: /Task assigned to you/ })).toBeVisible({ timeout: 30_000 });
    // What cannot be turned off says "Always on" and has no switch.
    await expect(settings.getByText("Always on").first()).toBeVisible();
    await expect(settings.getByRole("switch", { name: /Ownership transfer/ })).toHaveCount(0);
    await page.screenshot({ path: `audit-shots/notification-settings-${name}-${mode}.png` });
  }

  // My own list: two coming events I am going to, then a time change, so the event trigger writes the notices itself.
  const admin = new Client({ connectionString: read(".admin") });
  await admin.connect();
  const origin = new URL(page.url()).origin, when = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  // A registration needs a community (or a public page) that admits the person.
  const made = await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Volunteers circle", slug: "volunteers-circle-pictures" } });
  expect(made.ok()).toBe(true);
  const circle = (await admin.query("select id from communities where slug='volunteers-circle-pictures'")).rows[0].id as string;
  await admin.query("update communities set status='published' where id=$1", [circle]);
  for (const [title, hours] of [["Volunteer morning", 48], ["Family service", 96]] as const) {
    const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`;
    const fields = { title, description: "Synthetic event.", timeZone: "Europe/London", startsAt: when(hours), endsAt: when(hours + 2), capacity: 40, joinUrl: null, location: "Main hall", reminderMinutes: 60 };
    expect((await page.request.put(url, { headers: { origin }, data: { version: 0, ...fields } })).ok()).toBe(true);
    expect((await page.request.patch(url, { headers: { origin }, data: { version: 1, action: "publish" } })).ok()).toBe(true);
    expect((await page.request.put(`${url}/communities/${circle}`, { headers: { origin }, data: {} })).ok()).toBe(true);
    const rsvp = await page.request.put(`${url}/rsvp`, { headers: { origin }, data: { state: "going", expectedVersion: 0 } });
    expect(rsvp.ok(), await rsvp.text()).toBe(true);
    await admin.query("update events set starts_at = starts_at + interval '30 minutes', ends_at = ends_at + interval '30 minutes' where tenant_id=$1 and id=$2", [tenant, id]);
  }
  await admin.end();
  // A new account meets the two welcome steps first.
  await page.goto("/account/welcome", { timeout: 120_000 });
  const skip = page.getByRole("button", { name: "Skip" });
  for (let step = 0; step < 2 && await skip.isVisible().catch(() => false); step++) { await skip.click(); await page.waitForTimeout(1500); }
  for (const [name, size] of [["1440", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto("/account/welcome", { timeout: 120_000 });
    const bell = page.locator(name === "phone" ? "[data-phone-notifications]" : "[data-home-header-bell]").locator("visible=true").first();
    await expect(bell).toBeVisible({ timeout: 60_000 });
    await expect(async () => { await bell.click(); await expect(page.locator("[data-notification-rows]").locator("visible=true").first()).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 60_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `audit-shots/notifications-personal-${name}-${mode}.png` });
  }
});
