import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { listChurch } from "./helpers/listed-church";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Fixes on the personal app: the way into a ministry from Profile, and an event answer that stays quiet until given.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const headers = { origin };
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/personal-fixes";

test("Profile opens a ministry, and an RSVP is quiet until answered", async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  // No ministry, no group.
  await page.goto("/account/profile");
  await expect(page.getByRole("heading", { name: "Profile" }).first()).toBeAttached();
  await expect(page.locator("[data-profile-ministries]")).toHaveCount(0);

  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/account/profile");
    const row = page.locator("[data-profile-ministries]").getByRole("link", { name: "Grace Community Church" });
    await expect(row).toBeVisible();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include("[data-profile-ministries]").analyze()).violations).toEqual([]);
    await page.screenshot({ path: `${shots}/profile-${width}.png` });
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/`));
  }

  const api = `/api/workspaces/${tenant}/communities`, slug = `fix-${randomUUID().slice(0, 8)}`;
  const community = await (await page.request.post(api, { headers, data: { name: "Young adults", slug } })).json() as { id: string; version: number };
  expect((await page.request.post(`${api}/${community.id}/publish`, { headers, data: { version: community.version, published: true } })).ok()).toBe(true);
  const eventId = randomUUID(), events = `/api/workspaces/${tenant}/events/${eventId}`, start = Date.now() + 3 * 86_400_000;
  expect((await page.request.put(events, { headers, data: { version: 0, title: "Soon supper", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(events, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  expect((await page.request.put(`${events}/communities/${community.id}`, { headers, data: {} })).ok()).toBe(true);
  await page.goto(`/communities/${slug}/events/${eventId}`);
  const answers = page.getByRole("group", { name: "Your response" }), going = answers.getByRole("button", { name: "Going", exact: true }), not = answers.getByRole("button", { name: "Not going" });
  // As drawn for a community event: Going is the blue one before an answer; neither is ticked until answered.
  await expect(going).toHaveAttribute("data-variant", "default");
  await expect(not).toHaveAttribute("data-variant", "outline");
  await expect(answers.locator("svg")).toHaveCount(0);
  await going.click();
  await expect(going).toHaveAttribute("aria-pressed", "true");
  await expect(going).toHaveAttribute("data-variant", "default");
  await expect(going.locator("svg")).toHaveCount(1);
  await expect(not).toHaveAttribute("data-variant", "outline");
  await page.screenshot({ path: `${shots}/rsvp-390.png` });

  // A tap on an answer made before the page is ready is kept, and counts once it is.
  let release = () => {};
  const gate = new Promise<void>((done) => { release = done; });
  await page.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue(); });
  await page.goto(`/communities/${slug}/events/${eventId}`, { waitUntil: "commit" });
  await not.click();
  release();
  await expect(not).toHaveAttribute("aria-pressed", "true");
  await page.unroute("**/_next/static/**/*.js*");

  // Giving up a seat at a full event is not replayed: the answer waits visibly until the page is ready.
  const fullId = randomUUID(), fullUrl = `/api/workspaces/${tenant}/events/${fullId}`;
  expect((await page.request.put(fullUrl, { headers, data: { version: 0, title: "Full supper", description: "", timeZone: "UTC", capacity: 1, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start + 7_200_000).toISOString(), endsAt: new Date(start + 9_000_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(fullUrl, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  expect((await page.request.put(`${fullUrl}/communities/${community.id}`, { headers, data: {} })).ok()).toBe(true);
  await page.goto(`/communities/${slug}/events/${fullId}`);
  await going.click();
  await expect(going).toHaveAttribute("aria-pressed", "true");
  let open = () => {};
  const held = new Promise<void>((done) => { open = done; });
  await page.route("**/_next/static/**/*.js*", async (route) => { await held; await route.continue(); });
  for (const path of [`/communities/${slug}/events/${fullId}`, "/account/events"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path, { waitUntil: "commit" });
    const seat = (path === "/account/events" ? page.locator("li", { hasText: "Full supper" }) : page.locator("main")).getByRole("button", { name: "Not going" });
    await expect(seat).toBeDisabled();
    await expect(seat).toHaveAttribute("aria-busy", "true");
  }
  open();
  await page.unrouteAll({ behavior: "wait" });
  await page.setViewportSize({ width: 390, height: 844 });

  // Before its scripts run, the calendar draws no add at all.
  const bare = await page.context().browser()!.newContext({ baseURL: origin, javaScriptEnabled: false, storageState: await page.context().storageState(), viewport: { width: 390, height: 844 } });
  try {
    const early = await bare.newPage();
    await early.goto("/account/calendar");
    await expect(early.getByRole("button", { name: "New event" })).toHaveCount(0);
  } finally { await bare.close(); }

  // The calendar's own event form, for the eye.
  await page.goto("/account/calendar");
  await page.getByRole("button", { name: "New event" }).filter({ visible: true }).click();
  await expect(page.locator("[data-calendar-form]")).toBeVisible();
  await page.screenshot({ path: `${shots}/event-form-390.png` });
});

test("the Churches chips work before the page's scripts run", async ({ browser }) => {
  test.setTimeout(240_000);
  // Wide screens show the chips beside the map at once; a phone keeps them in the map's list.
  const context = await browser.newContext({ baseURL: origin, javaScriptEnabled: false, viewport: { width: 1440, height: 900 } }), page = await context.newPage();
  try {
    await signIn(page);
    await page.goto("/account/churches");
    const chips = page.getByRole("navigation", { name: "Church filters" });
    await chips.getByRole("link", { name: "Following" }).click();
    await expect(page).toHaveURL(/show=following/);
    await expect(chips.getByRole("link", { name: "Following" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("You are not following any church").filter({ visible: true }).first()).toBeVisible();
    await chips.getByRole("link", { name: "All" }).click();
    await expect(page).toHaveURL(/\/account\/churches$/);
  } finally { await context.close(); }
});

test("a long address on Profile wraps so its domain stays readable", async ({ page }) => {
  await signIn(page, `a-rather-long-personal-address-${randomUUID()}@example.invalid`);
  await page.goto("/account/profile");
  const email = page.locator("[data-account-profile-card] p").last();
  await expect(email).toContainText("@example.invalid");
  expect(await email.evaluate((node) => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
});

test("Churches keeps the map's place while the page loads", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signIn(page);
  // There is a map only when a church is listed.
  await listChurch(page);
  // A map file that answers slowly enough never to fail here: only the frame is measured.
  await page.route("**/*.pmtiles", () => undefined);
  const bare = await browser.newContext({ baseURL: origin, javaScriptEnabled: false, storageState: await page.context().storageState(), viewport: { width: 390, height: 844 } });
  try {
    const early = await bare.newPage();
    const frame = async (on: typeof page) => { await on.goto("/account/churches"); const box = await on.locator("[data-church-map-all]").boundingBox(); return box && [Math.round(box.y), Math.round(box.height)]; };
    const before = await frame(early);
    expect(before).not.toBeNull();
    await expect.poll(async () => frame(page)).toEqual(before);
  } finally { await bare.close(); }
});
