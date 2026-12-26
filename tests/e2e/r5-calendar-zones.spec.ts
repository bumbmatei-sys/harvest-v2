import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Personal Calendar near midnight in America/New_York: an event is a moment in its own zone, a reminder is the person's own day and clock time, and "today" is the
// person's day even while UTC has already moved on. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const zone = "America/New_York", headers = { origin };

/** The New York calendar day of an instant, and the instant of a New York wall time on such a day. */
const dayIn = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
function instant(day: string, clock: string) {
  const guess = new Date(`${day}T${clock}:00Z`);
  const shown = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(guess);
  const part = (type: string) => shown.find((item) => item.type === type)!.value;
  return new Date(guess.getTime() + (guess.getTime() - Date.parse(`${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:00Z`)));
}

test("Calendar keeps late-evening events, reminders and today on the person's own day", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  // Tomorrow in New York, so the event can be published ahead of the server's clock.
  const day = dayIn(new Date(Date.now() + 86_400_000)), startsAt = instant(day, "23:30");
  expect(startsAt.toISOString().slice(0, 10)).not.toBe(day);
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const slug = `zones-${Date.now().toString(36)}`;
  const community = (await (await owner.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name: "Night Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  let current = (await (await owner.request.get(api)).json()) as { version: number };
  current = await (await owner.request.patch(api, { headers, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${api}/publish`, { headers, data: { version: current.version, published: true } })).ok()).toBe(true);
  const id = crypto.randomUUID();
  expect((await owner.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers, data: { version: 0, title: "Late prayer watch", description: "", timeZone: "UTC", capacity: null,
    reminderMinutes: null, joinUrl: "https://meet.example.test/room", startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + 900_000).toISOString() } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, id, community.id]); } finally { await admin.end(); }
  expect((await owner.request.patch(`/api/workspaces/${tenant}/events/${id}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", timezoneId: zone }), member = await context.newPage();
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = member.getByRole("dialog", { name: "Join Night Group" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });
  const event = (await (await member.request.get(`/api/workspaces/${tenant}/events/${id}`)).json()) as { rsvpVersion: number };
  expect((await member.request.put(`/api/workspaces/${tenant}/events/${id}/rsvp`, { headers, data: { state: "going", expectedVersion: event.rsvpVersion } })).ok()).toBe(true);
  expect((await member.request.post("/api/account/reminders", { headers, data: { action: "create", title: "Close the day", dueOn: day, dueTime: "23:45" } })).ok()).toBe(true);

  // 23:50 in New York: UTC is already on the next day, the person's "today" is not.
  await member.clock.setFixedTime(instant(day, "23:50"));
  await member.goto("/account/calendar");
  await expect(member.locator(`[data-day="${day}"]`)).toHaveAttribute("aria-pressed", "true");
  const rows = member.getByTestId("calendar-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Late prayer watch" })).toContainText("11:30 PM");
  await expect(rows.filter({ hasText: "Close the day" })).toContainText("11:45 PM");
  await context.close();
});
