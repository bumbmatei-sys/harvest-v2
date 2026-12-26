import { mkdir, readFile } from "node:fs/promises";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { webkitNoise } from "./helpers/webkit";

// Book a meeting, the team's screens as drawn (docs/design/reference/booking), on a phone and a computer, light and dark. Synthetic people only.
const expect = baseExpect.configure({ timeout: 30_000 });
const zone = "America/New_York";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: zone });
const shots = process.env.HARVEST_E2E_SHOTS ?? "docs/screenshots/bookings-team";
async function check(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.mouse.move(0, 0);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`).toBe(true);
    await page.screenshot({ path: `${shots}/${name}-${scheme}.png`, animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("[data-bookings] button, [data-booking-editor] button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });
async function open(page: Page, url: string) { await page.goto(url, { timeout: 120_000 }); await hydrated(page); }

/** A made-up visitor books through the public address, with the six-digit code from the test mailbox. */
async function book(browser: Browser, handle: string, kind: string, person: { name: string; email: string; phone?: string; note?: string }, day: string, clock: string) {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.88.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
  const api = `${origin}/@${handle}/booking`, headers = { origin };
  const offer = await (await context.request.get(api, { timeout: 120_000 })).json() as { proof: string };
  const { slots } = await (await context.request.get(`${api}/slots?${new URLSearchParams({ kind, from: day, days: "1", timeZone: zone })}`, { timeout: 120_000 })).json() as { slots: string[] };
  const startsAt = slots.find((slot) => new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(new Date(slot)) === clock);
  expect(startsAt, `${day} ${clock} in ${slots.join(" ")}`).toBeTruthy();
  // A form sent within a second of being read is taken for a machine.
  await new Promise((done) => setTimeout(done, 1_200));
  const held = await context.request.post(`${api}/hold`, { headers, timeout: 120_000, data: { kind, startsAt, timeZone: zone, name: person.name, email: person.email, phone: person.phone ?? null, note: person.note ?? null, requestId: crypto.randomUUID(), proof: offer.proof } });
  const hold = await held.json() as { outcome: string; hold: string };
  expect(hold.outcome, await held.text()).toBe("held");
  let code = "";
  await expect.poll(async () => {
    const mails = (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.booking-codes`, "utf8").catch(() => "")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string; code: string });
    code = mails.filter((mail) => mail.to === person.email).at(-1)?.code ?? "";
    return code.length;
  }).toBe(6);
  const done = await context.request.post(`${api}/confirm`, { headers, data: { hold: hold.hold, code }, timeout: 120_000 });
  expect((await done.json() as { outcome: string }).outcome, await done.text()).toBe("booked");
  await context.close();
}

test("a member sets their times, makes meetings and sees who booked", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => { if (!webkitNoise(page, error.message)) errors.push(`${page.url()} ${error.message}`); });
  // A browser knows its own list of time zones (Safari's is not the server's). The screen must not depend on it while it takes over the page.
  await page.addInitScript(() => { const all = Intl.supportedValuesOf.bind(Intl); Intl.supportedValuesOf = (key) => all(key).slice(1); });
  const stamp = Date.now().toString(36), handle = `team-${stamp}`, headers = { origin };
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" }, timeout: 120_000 })).json()).tenantId as string;
  const base = `/workspaces/${tenant}/bookings`, ws = `/api/workspaces/${tenant}`, api = `${ws}/booking`;
  const me = async () => (await (await page.request.get(api, { timeout: 120_000 })).json()).me;

  // Days, a day off and the calendar, on the phone.
  await open(page, `${base}?tab=times`);
  await page.getByRole("switch", { name: "Take bookings" }).click();
  await expect.poll(async () => (await me()).offered).toBe(true);
  await page.getByRole("switch", { name: "Saturday" }).click();
  await expect.poll(async () => (await me()).hours[5].length).toBe(1);
  await page.locator("[data-booking-add-off]").click();
  await page.getByLabel("First day").fill("2026-12-24");
  await page.getByLabel("Last day").fill("2027-01-04");
  await page.getByLabel("Name (optional)").fill("Christmas");
  await page.locator("[data-booking-save-off]").click();
  await expect(page.getByText("Christmas", { exact: true })).toBeVisible();
  const free = [{ from: "09:00", to: "12:00" }, { from: "14:00", to: "16:30" }];
  expect((await page.request.put(`${api}/me`, { headers, data: { offered: true, timeZone: zone, hours: [[], free, free, free, [], [], []], hideBusy: true, videoProvider: "google_meet", videoLink: "https://meet.google.com/abc-defg-hij", waitingRoomSeen: true }, timeout: 120_000 })).status()).toBe(200);
  await open(page, `${base}?tab=times`);
  await check(page, "times");
  // Narrow phones: a day with two ranges keeps its switch inside the card.
  for (const width of [360, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => page.locator("[data-booking-day]").evaluateAll((rows) => rows.every((row) => row.querySelector('[role="switch"]')!.getBoundingClientRect().right <= row.getBoundingClientRect().right - 8)), { message: `switches at ${width}` }).toBe(true);
  }
  await page.screenshot({ path: `${shots}/times-375.png` });
  await page.setViewportSize({ width: 390, height: 844 });

  // The first meeting, made on the screen.
  await open(page, `${base}?tab=meetings`);
  await page.getByRole("link", { name: "New meeting" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/meetings/new$`), { timeout: 90_000 });
  await hydrated(page);
  await page.locator("[data-booking-save]").click();
  await expect(page.getByText("Give it a name.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Talk and pray");
  await page.getByRole("textbox", { name: "Address" }).fill("Grace Church, 12 Garden Street");
  await page.locator("[data-booking-save]").click();
  await expect(page).toHaveURL(new RegExp(`${base}\\?tab=meetings$`), { timeout: 90_000 });
  await expect(page.locator("[data-booking-kind]")).toContainText("30 minutes, in person");
  const shared = { address: "", directions: "", breakMinutes: 15, noticeHours: 24, maxPerDay: 4, emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true };
  const kinds: string[] = [];
  for (const kind of [{ name: "A phone call", minutes: 15, place: "phone" }, { name: "Before your baptism", minutes: 45, place: "video" }]) kinds.push((await (await page.request.post(`${api}/kinds`, { headers, data: { ...shared, ...kind }, timeout: 120_000 })).json()).id);
  const talk = (await (await page.request.get(api)).json()).kinds.find((kind: { name: string }) => kind.name === "Talk and pray").id as string;

  // The public page, so there is a link to share. A page is published with its picture.
  const owned = await (await page.request.get(`${ws}/link-in-bio`, { timeout: 120_000 })).json();
  expect((await page.request.put(`${ws}/link-in-bio`, { headers, data: { version: owned.version, handle, definition: { ...owned.draft, name: "Grace Church", cover: false, blocks: [{ type: "text", id: "text0001", hidden: false, tab: owned.draft.tabs?.[0]?.id ?? "home", title: "", body: "Sundays at 10:00. Everyone is welcome." }] } } })).status()).toBe(200);
  await page.goto(`/workspaces/${tenant}/link-in-bio`, { timeout: 120_000 });
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  const version = (await (await page.request.get(`${ws}/link-in-bio`)).json()).version as number;
  const published = await page.request.post(`${ws}/link-in-bio/publication`, { headers, data: { action: "publish", version }, timeout: 120_000 });
  expect(published.status(), await published.text()).toBe(200);

  await open(page, `${base}?tab=meetings`);
  await check(page, "meetings");
  await open(page, base);
  await expect(page.locator("[data-booking-empty-copy]")).toBeVisible();
  await check(page, "empty");
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, base);
  await check(page, "empty-desktop");
  await page.setViewportSize({ width: 390, height: 844 });

  await book(browser, handle, talk, { name: "Maya Reed", email: `maya-${stamp}@example.org`, note: "We moved here in autumn and would love to get to know the church." }, "2027-01-05", "10:00 AM");
  await book(browser, handle, kinds[0], { name: "Jonas Olsen", email: `jonas-${stamp}@example.org`, phone: "(555) 010-0142" }, "2027-01-05", "2:00 PM");
  await book(browser, handle, kinds[1], { name: "Sara Bell", email: `sara-${stamp}@example.org` }, "2027-01-06", "9:00 AM");
  await book(browser, handle, talk, { name: "Tom Wells", email: `tom-${stamp}@example.org` }, "2027-01-12", "9:00 AM");

  await open(page, base);
  await expect(page.locator("[data-booking]")).toHaveCount(4);
  await check(page, "list");

  // Open one, move it, cancel it.
  await page.locator("[data-booking]", { hasText: "Maya Reed" }).getByRole("button").click();
  const drawer = page.locator("[data-booking-drawer]");
  await expect(drawer).toContainText("Talk and pray, in person");
  await check(page, "one");
  // No answer to the times is said and can be tried again.
  let down = true;
  await page.route("**/booking/bookings/*/slots?**", (route) => (down ? route.abort() : route.continue()));
  await drawer.locator("[data-booking-move]").click();
  await expect(drawer.locator("[data-slot-failed]")).toContainText("Couldn't load the times.", { timeout: 90_000 });
  down = false;
  await drawer.getByRole("button", { name: "Try again" }).click();
  await expect(drawer.locator("[data-slot-times] button").first()).toBeVisible({ timeout: 90_000 });
  await check(page, "move");
  // Narrow phones: all seven days are inside the calendar's card.
  for (const width of [360, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => drawer.locator("[data-slot-card]").evaluate((card) => Math.max(...[...card.querySelectorAll("td")].map((cell) => cell.getBoundingClientRect().right)) <= card.getBoundingClientRect().right + 0.5), { message: `calendar at ${width}` }).toBe(true);
  }
  await page.screenshot({ path: `${shots}/move-375.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await drawer.locator("[data-slot-times] button").last().click();
  await drawer.locator("[data-booking-move-save]").click();
  await expect(page.getByText("Meeting moved.")).toBeVisible();
  await page.locator("[data-booking]", { hasText: "Tom Wells" }).getByRole("button").click();
  await drawer.locator("[data-booking-cancel]").click();
  await expect(page.getByRole("alertdialog")).toContainText("Harvest doesn't send emails yet, so let Tom know yourself.");
  await check(page, "cancel");
  await page.getByRole("button", { name: "Cancel the meeting" }).click();
  await expect(page.locator("[data-booking]")).toHaveCount(3);
  // A notice leads to the booking itself.
  const first = await page.locator("[data-booking]").first().getAttribute("data-booking");
  await open(page, `${base}?booking=${first}`);
  await expect(drawer).toBeVisible();

  // The editors.
  await open(page, `${base}/meetings/${talk}`);
  await check(page, "kind");
  // Something typed: Back asks first.
  await page.getByLabel("Name", { exact: true }).fill("Talk and pray together");
  await page.getByTestId("phone-detail-back").click();
  await expect(page.getByRole("alertdialog")).toContainText("Discard your changes?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Talk and pray together");
  await page.getByLabel("Name", { exact: true }).fill("Talk and pray");
  await page.locator('[data-booking-rule="breakMinutes"]').click();
  await page.getByRole("radio", { name: "30 min" }).last().click();
  await expect(page.locator('[data-booking-rule="breakMinutes"]')).toContainText("30 min");
  await open(page, `${base}/meetings/${kinds[1]}`);
  await expect(page.getByRole("radio", { name: "Google Meet" })).toBeChecked();
  await page.getByLabel("Your meeting link").fill("https://rooms.example.org/call");
  await expect(page.getByRole("radio", { name: "Another link" })).toBeChecked();
  await page.getByLabel("Your meeting link").fill("https://meet.google.com/abc-defg-hij");
  await check(page, "vkind");
  await page.getByLabel("Your meeting link").fill("http://not-safe.example");
  await page.locator("[data-booking-save]").click();
  await expect(page.getByText("Use a link that starts with https://")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, base);
  await check(page, "list-desktop");
  await open(page, `${base}/meetings/${talk}`);
  await expect(page.locator("[data-slot-picker]")).toBeVisible();
  await check(page, "kind-desktop");
  expect(errors).toEqual([]);
});
