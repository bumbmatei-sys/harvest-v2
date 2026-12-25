import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// "Next steps": when the first list is done, the same card goes on once with a short second list, on the ministry Home and on the personal Home.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.ONBOARDING_SHOTS ?? "audit-shots/onboarding";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2 });

async function shot(page: Page, name: string) {
  await page.mouse.move(0, 0);
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      // The phone header's bell is a chunk of its own: wait for it, or the round button is pictured empty.
      if (width === 390) await expect(page.locator("[data-phone-notifications] svg, a[href='/account/notifications'] svg").filter({ visible: true }).first()).toBeVisible();
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function database() {
  const db = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await db.connect();
  return db;
}

test("both cards go on to Next steps once the first list is done", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, `next-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Ana Mendes", locale: null, cityRegion: null } })).ok()).toBe(true);
  const made = await page.request.post("/api/workspaces", { headers, data: { name: "Hope Chapel", audience: "church", goal: "events", setup: true } });
  expect(made.ok()).toBe(true);
  const tenant = (await made.json()).tenantId as string;
  const userId = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  const card = page.locator("[data-first-steps]").filter({ visible: true });
  const ids = () => card.locator("[data-first-step]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-first-step")).filter(Boolean));

  // The ministry: a church organizing events does its four steps (event, service times, people, share).
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(card.getByRole("heading", { name: "First steps" })).toBeVisible();
  const eventId = randomUUID(), starts = Date.now() + 5 * 86_400_000;
  expect((await page.request.put(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", capacity: null,
    location: "Main hall", joinUrl: null, startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(`/api/workspaces/${tenant}/events/${eventId}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Synthetic visitor" } })).status()).toBe(201);
  let db = await database();
  try {
    await db.query("insert into ministry_profiles(tenant_id) values ($1) on conflict do nothing", [tenant]);
    await db.query("insert into ministry_locations(tenant_id,name,address1,city,country,service_times) values ($1,'Main','1 Road','Lisbon','PT','[\"Sunday 10:00\"]')", [tenant]);
  } finally { await db.end(); }
  await page.reload();
  await expect(card.getByRole("heading", { name: "Next steps" })).toBeVisible();
  const second = await ids();
  expect(second.length).toBeGreaterThanOrEqual(2);
  expect(second).not.toContain("event");
  await shot(page, "ministry-next-steps");
  await page.reload();
  await expect(card.getByRole("heading", { name: "Next steps" })).toBeVisible();
  expect(await ids()).toEqual(second);

  // The person: a plan, a church and a community, then verse, note and event.
  await page.goto("/account/welcome");
  await expect(card.getByRole("heading", { name: "First steps" })).toBeVisible();
  const planId = randomUUID();
  db = await database();
  try {
    await db.query("insert into reading_plans(tenant_id,id,draft) values ($1,$2,'{}')", [tenant, planId]);
    await db.query("insert into personal_reading_plans(user_id,plan_id) values ($1,$2)", [userId, planId]);
    await db.query("insert into church_follows(user_id,tenant_id) values ($1,$2)", [userId, tenant]);
  } finally { await db.end(); }
  const slug = `next-${Date.now().toString(36)}`, api = `/api/workspaces/${tenant}/communities`;
  const community = await (await page.request.post(api, { headers, data: { name: "Next Circle", slug } })).json() as { id: string; version: number };
  const settings = await (await page.request.patch(`${api}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json() as { version: number };
  expect((await page.request.post(`${api}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
  await page.reload();
  await expect(card.getByRole("heading", { name: "Next steps" })).toBeVisible();
  await expect(card.locator('[data-first-step="verse"]')).toBeVisible();
  await expect(card.locator('[data-first-step="note"]')).toBeVisible();
  await shot(page, "personal-next-steps");
});
