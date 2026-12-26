import { mkdir } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { discoverAdmin } from "./helpers/discover";
import { publishHost } from "./helpers/public-events";
import { webkitNoise } from "./helpers/webkit";

// What a guest sees (drawings: docs/design/reference/missing-screens): join online only when Going, their registration with its code, the waiting list and a cancellation.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.EVENT_SHOTS ?? "audit-shots/event-guests";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2 });

async function shot(page: Page, name: string) {
  await page.mouse.move(0, 0);
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png`, fullPage: true });
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`).toBe(true);
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("a guest joins online, shows their code, waits for a seat and reads a cancellation", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page, `events-host-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const handle = `grace-${Date.now().toString(36)}`;
  const admin = await discoverAdmin();
  try { await publishHost(admin, page, tenant, handle, "Grace Church"); } finally { await admin.end(); }
  async function event(title: string, data: Record<string, unknown>) {
    const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, startsAt = new Date(Date.now() + 20 * 60_000);
    expect((await page.request.put(url, { headers, data: { version: 0, title, description: "Everyone is welcome.", timeZone: "UTC", capacity: null, reminderMinutes: 1440, joinUrl: null, location: "Riverside Park, 12 River Road, Dayton",
      startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + 7_200_000).toISOString(), ...data } })).ok()).toBe(true);
    expect((await page.request.patch(url, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    const listed = await page.request.put(`${url}/public-page`, { headers, data: { listed: true, online: Boolean(data.joinUrl), showLocation: !data.joinUrl } });
    expect(listed.ok(), await listed.text()).toBe(true);
    return { id, url, path: `/@${handle}/events/${(await listed.json() as { slug: string }).slug}` };
  }
  const online = await event("Evening prayer online", { joinUrl: "https://meet.example.test/evening", location: null });
  const picnic = await event("Summer picnic", {});
  const camp = await event("Family camp", { capacity: 1, startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), endsAt: new Date(Date.now() + 5 * 86_400_000).toISOString() });
  // The only seat is the host's (answered on the public page, like any visitor), so the camp is full.
  const seat = await page.request.post(`${camp.path}/rsvp`, { headers, data: { state: "going" } });
  expect(await seat.json()).toEqual({ outcome: "ok", rsvp: "going" });
  const email = `events-guest-${randomUUID()}@example.invalid`;
  const [a, b, c] = createHash("sha256").update(email).digest();
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: 2, extraHTTPHeaders: { "x-forwarded-for": `10.${a}.${b}.${c}` } });
  const guest = await context.newPage();
  const errors: string[] = [];
  guest.on("pageerror", (error) => { if (!webkitNoise(guest, error.message)) errors.push(error.message); });
  try {
    await signIn(guest, email);
    expect((await guest.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Maria Ochoa", locale: null, cityRegion: null } })).ok()).toBe(true);
    // Online: no link until the answer is Going, and never in the page's source.
    await guest.goto(online.path);
    expect(await guest.content()).not.toContain("meet.example.test");
    await expect(guest.locator("[data-join-online]")).toHaveCount(0);
    await guest.getByRole("button", { name: "Going", exact: true }).click();
    await expect(guest.locator("[data-join-online]")).toHaveAttribute("href", "https://meet.example.test/evening");
    const answer = guest.locator("[data-answer-row]");
    await expect(answer).toContainText("You’re going");
    await expect(guest.getByRole("button", { name: "Add to calendar" })).toBeVisible();
    // The answer buttons come back only to change it.
    await expect(guest.getByRole("button", { name: "Not going", exact: true })).toHaveCount(0);
    await answer.getByRole("button", { name: "Change" }).click();
    await guest.getByRole("button", { name: "Going", exact: true }).click();
    await expect(answer).toContainText("You’re going");
    await shot(guest, "join-online");

    // Waiting list.
    await guest.goto(camp.path);
    await guest.getByRole("button", { name: "Join the waiting list" }).click();
    await expect(answer).toContainText("You’re on the waiting list");
    await expect(guest.getByRole("button", { name: "Leave the waiting list" })).toBeEnabled();
    await shot(guest, "waiting-list");
    await guest.reload();
    await expect(guest.locator("[data-waiting]")).toBeVisible();

    // Their registration: the code, the calendar and the way to change the answer.
    await guest.goto(picnic.path);
    await guest.getByRole("button", { name: "Going", exact: true }).click();
    await expect(answer).toContainText("You’re going");
    await guest.goto("/account/events");
    await guest.getByText("Summer picnic").filter({ visible: true }).first().click();
    await guest.getByRole("link", { name: "Open event page" }).click();
    await expect(guest).toHaveURL(new RegExp(`/account/events/${tenant}/${picnic.id}$`));
    await expect(guest.locator("[data-registration-code] [data-pass-code]")).toBeVisible();
    await expect(guest.getByRole("link", { name: "Calendar" })).toHaveAttribute("href", new RegExp("/calendar$"));
    await expect(guest.locator("[data-registration-code]")).toContainText("Maria Ochoa");
    await shot(guest, "my-registration");

    // The host's guest list names the public guest, without "Lapsed", and check-in offers to check them in.
    const list = page.locator("[data-roster-list]");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/workspaces/${tenant}/events/${picnic.id}/roster`);
    await expect(list).toContainText("Maria Ochoa");
    await expect(list).toContainText("Going");
    await expect(page.locator("main")).not.toContainText("Lapsed");
    await shot(page, "guest-responses");
    await page.goto(`/workspaces/${tenant}/events/${picnic.id}/roster?view=check-in`);
    await expect(page.getByRole("button", { name: "Check in Maria Ochoa" })).toBeVisible();
    await expect(page.locator("[data-checkin-counts]")).toHaveText("0 of 1 checked in");
    await shot(page, "guest-check-in");

    // Cancelled by the host, with a few words.
    const version = (await (await page.request.get(picnic.url)).json() as { version: number }).version;
    expect((await page.request.patch(picnic.url, { headers, data: { action: "cancel", version, message: "Heavy rain is on the way. We hope to see you in July." } })).ok()).toBe(true);
    await guest.goto(picnic.path);
    await expect(guest.locator("[data-event-cancelled]")).toContainText("Heavy rain is on the way.");
    await shot(guest, "cancelled");
    await guest.goto(`/account/events/${tenant}/${picnic.id}`);
    await expect(guest.locator("[data-cancel-message]")).toContainText("Heavy rain");
    await expect(guest.getByRole("link", { name: "Calendar" })).toHaveCount(0);
    await shot(guest, "registration-cancelled");
    await guest.goto("/account/events");
    await expect(guest.getByText("Summer picnic").filter({ visible: true }).first()).toBeVisible();
    await shot(guest, "my-events");
    // Home's "Upcoming events" never offers a cancelled one.
    await guest.goto("/account/welcome");
    await expect(guest.locator("[data-personal-home]")).toBeVisible();
    await expect(guest.locator("[data-home-event]").filter({ hasText: "Summer picnic" })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});
