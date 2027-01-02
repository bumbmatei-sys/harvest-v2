import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// U07 repeating events: make an event repeat in the editor, change and cancel "which dates", phone and desktop, dark and light.
// Synthetic events only. Screenshots go to U07_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";
/** The next Sunday, 10:00 to 11:30 in Bucharest winter time, at least two days out. */
function sunday() {
  const day = new Date(Date.now() + 2 * 86_400_000);
  day.setUTCDate(day.getUTCDate() + ((7 - day.getUTCDay()) % 7));
  day.setUTCHours(8, 0, 0, 0);
  return day.getTime();
}

async function shots(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
  }
}

async function pickDay(page: Page, button: string, day: Date) {
  await page.locator(button).click();
  const calendar = page.locator("[data-slot=popover-content]");
  const label = day.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  await expect(calendar.locator("[data-day]").first()).toBeAttached();
  for (let n = 0; n < 24 && !(await calendar.getByText(label).first().isVisible()); n++) await calendar.getByRole("button", { name: /next month/i }).click();
  await calendar.locator(`[data-day="${day.toISOString().slice(0, 10)}"] button, button[data-day="${day.toISOString().slice(0, 10)}"]`).first().click();
}

for (const width of [390, 1440]) {
  test(`a weekly event at ${width}px: repeat, change and cancel which dates`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = sunday();
    expect((await page.request.put(url, { headers: { origin }, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "Europe/Bucharest",
      capacity: null, reminderMinutes: null, joinUrl: null, startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() } })).ok()).toBe(true);

    await page.goto(`/workspaces/${tenant}/events/${id}`);
    const main = page.locator("main"), drawer = page.locator("[data-event-drawer]");
    // A draft takes its repeat in the drawer; the dates are made when it is left or published.
    await page.locator("[data-event-row=repeat]").click();
    await drawer.getByText("Every week", { exact: true }).click();
    await pickDay(page, "#event-until", new Date(start + 29 * 86_400_000));
    await expect(drawer.locator("[data-planned-dates] li")).toHaveCount(5);
    await drawer.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Back" }).filter({ visible: true }).click();
    await page.waitForURL(/\/events$/);
    await page.goto(`/workspaces/${tenant}/events/${id}`);
    await page.locator("[data-event-row=repeat]").click();
    const dates = page.locator("[data-series-dates] li");
    // The next few dates; the rest on request.
    await expect(dates).toHaveCount(4);
    await drawer.getByRole("button", { name: "Show all dates" }).click();
    await expect(dates).toHaveCount(5);
    await expect(drawer.getByRole("radio", { name: "Every week" })).toBeDisabled();
    await shots(page, "u07-repeat-schedule", width);
    await drawer.getByRole("button", { name: "Done" }).click();
    // A draft changes all its dates as it is typed; which dates a change is for is asked once it is published.
    await page.locator("[data-event-primary]").filter({ visible: true }).click();
    await page.waitForURL(new RegExp(`/events/${id}$`));
    await expect(page.locator("[data-event-team]")).toBeVisible();
    await page.goto(`/workspaces/${tenant}/events/${id}/edit`);

    // A change to one date of a series asks which dates it is for.
    await page.locator("[data-event-row=when]").click();
    await page.locator("#event-start-time").fill("11:00");
    await drawer.getByRole("button", { name: "Done" }).click();
    await page.locator("[data-event-primary]").filter({ visible: true }).click();
    const sheet = page.locator("[data-series-scope]");
    await expect(sheet.getByRole("radio")).toHaveCount(3);
    expect(await smallTouchTargets(page, { scope: "[data-series-scope]", heightOnly: true })).toEqual([]);
    await shots(page, "u07-repeat-which", width);
    await sheet.getByRole("radio", { name: "All dates" }).click();
    await sheet.getByRole("button", { name: "Save changes" }).click();
    await expect(sheet).toHaveCount(0);

    // "End series" is about the dates to come: one date is not offered, and nothing is cancelled by looking.
    await page.goto(`/workspaces/${tenant}/events/${id}/edit`);
    await page.locator("[data-event-menu]").filter({ visible: true }).click();
    await page.getByRole("menuitem", { name: "Change how it repeats" }).click();
    await page.getByRole("button", { name: "End series" }).click();
    await expect(sheet.getByRole("radio")).toHaveCount(2);
    await expect(sheet.getByRole("radio", { name: "This and following dates" })).toBeChecked();
    await shots(page, "u07-repeat-end", width);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.locator("[data-event-row=repeat]").click();
    await expect(dates.filter({ hasText: /11:00/ }).first()).toBeVisible();

    await page.goto(`/workspaces/${tenant}/events`);
    // The plain list has one row for the series, with how many dates are to come.
    await expect(main.getByText("Sunday gathering").filter({ visible: true })).toHaveCount(1);
    await expect(width === 390 ? main.locator("[data-events-phone-rows]") : main.locator("[data-series-summary]")).toContainText(/Weekly.*5 dates/);
    await shots(page, "u07-repeat-list", width);
  });
}

// The journey with both people: staff lists a weekly gathering and cancels one date; a visitor sees the dates and answers all of them; staff sees the
// answers per date. Nothing is sent to anyone.
test("journey: staff runs a weekly gathering, a visitor answers all dates", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const handle = `weekly-${Date.now().toString(36)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByLabel("Short bio (one line)").fill("Gathering every week.");
  const picture = await page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 600 } });
  await page.locator('[data-testid="cover-input"]').nth(1).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByText("Photo updated.").first()).toBeVisible({ timeout: 90_000 });
  const step = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`) }).first();
  await step("Links and blocks").click();
  await page.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByLabel("Label").first().fill("Watch services");
  await page.getByLabel("Link", { exact: true }).first().fill("https://example.org/watch");
  await step("Publish").click();
  await page.getByLabel("Address name").fill(handle);
  await expect(page.getByText("Available.")).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.").first()).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });

  const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = sunday();
  const send = async (method: "put" | "patch" | "post", path: string, data: object) => expect((await page.request[method](path, { headers: { origin }, data })).status(), path).toBe(200);
  await send("put", url, { version: 0, title: "Sunday gathering", description: "Worship and a shared meal.", timeZone: "Europe/Bucharest", capacity: 40, reminderMinutes: null,
    joinUrl: null, location: "12 Main Street", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() });
  await send("patch", url, { action: "publish", version: 1 });
  await send("put", `${url}/public-page`, { listed: true, online: false, showLocation: true });
  await send("post", `${url}/series`, { version: 2, frequency: "weekly", until: new Date(start + 29 * 86_400_000).toISOString().slice(0, 10) });
  const listed = (await (await page.request.get(`${url}/series`)).json()).series.dates as { id: string }[];
  expect(listed).toHaveLength(5);
  const third = `/api/workspaces/${tenant}/events/${listed[2].id}`;
  await send("patch", third, { action: "cancel", version: (await (await page.request.get(third)).json()).version });
  const slug = (await (await page.request.get(`${url}/public-page`)).json()).slug as string;

  const context = await browser.newContext({ baseURL: origin, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const person = await context.newPage();
  await signIn(person);
  // The first read of their answers fails: "all dates" waits for it and offers Try again.
  let reads = 0;
  await person.route("**/rsvp", (route) => route.request().method() === "GET" && !reads++ ? route.fulfill({ status: 500, json: {} }) : route.fallback());
  await person.goto(`/@${handle}/events/${slug}`);
  await expect(person.getByText("Every week", { exact: true })).toBeVisible();
  await expect(person.getByRole("navigation", { name: "Other dates" }).getByRole("link")).toHaveCount(3);
  const all = person.getByRole("switch", { name: "Answer for all dates" });
  await all.click();
  await expect(person.getByRole("button", { name: "Going", exact: true })).toBeDisabled();
  await person.getByRole("button", { name: "Try again" }).click();
  await person.getByRole("button", { name: "Going", exact: true }).click();
  await expect(person.getByRole("status").filter({ hasText: "Going" })).toBeVisible();
  await shots(person, "u07-journey-person", 390);
  // None of these dates had an answer before: they are read again, so changing them all is announced first.
  // An answer given is said in the card; Change brings the buttons and the all-dates choice back.
  const row = person.locator("[data-answer-row]");
  await row.getByRole("button", { name: "Change" }).click();
  await all.click();
  await person.getByRole("button", { name: "Not going", exact: true }).click();
  await expect(person.getByRole("status")).toContainText("Also changes your answer");
  await expect(person.getByRole("button", { name: "Going", exact: true })).toHaveAttribute("aria-pressed", "true");
  await all.click();
  // Another date, answered through "all dates", shows that answer when opened.
  await person.getByRole("navigation", { name: "Other dates" }).getByRole("link").first().click();
  await expect(row).toContainText("You’re going");
  await context.close();

  await page.goto(url.replace("/api", ""));
  const dates = page.locator("[data-event-team] [data-event-date-row]");
  await expect(dates).toHaveCount(5);
  await expect(dates.filter({ hasText: "1 of 40 going" })).toHaveCount(4);
  await expect(dates.filter({ hasText: "Cancelled" })).toHaveCount(1);
  await shots(page, "u07-journey-staff", 1440);
});
