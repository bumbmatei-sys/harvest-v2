import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// U07 event screens: one-screen editor. Synthetic events only; nothing is sent. Screenshots go to U07_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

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

async function publishBio(page: Page, tenant: string, handle: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByLabel("Short bio (one line)").fill("Gathering every week.");
  // A plain synthetic mark as the ministry's picture.
  const picture = Buffer.from((await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 600;
    const paint = canvas.getContext("2d")!;
    paint.fillStyle = "#2f6f4f"; paint.fillRect(0, 0, 600, 600); paint.fillStyle = "#ffffff"; paint.font = "600 240px sans-serif"; paint.textAlign = "center"; paint.textBaseline = "middle"; paint.fillText("GC", 300, 310);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64");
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
}

for (const width of [390, 1440]) {
  test(`create a weekly event and publish it at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const errors: string[] = [];
    page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/events/new`);
    const screen = page.locator("[data-event-builder]");
    await screen.locator("#event-title").fill("Sunday gathering");
    await screen.locator("#event-description").fill("Worship and a shared meal.");
    // It saves itself and gets its own address, without a reload.
    await expect(page).toHaveURL(/\/events\/[0-9a-f-]+\/edit$/);
    await expect(screen.getByText("Draft, saved").filter({ visible: true })).toBeVisible();
    await screen.locator("[data-event-row=place]").click();
    await page.locator("#event-location").fill("12 Main Street");
    await page.locator("[data-event-drawer=place]").getByRole("button", { name: "Done" }).click();
    await screen.locator("[data-event-row=repeat]").click();
    const repeats = page.locator("[data-event-drawer=repeat]");
    await repeats.getByText("Every week", { exact: true }).click();
    const until = new Date(Date.now() + 30 * 86_400_000);
    await pickDay(page, "#event-until", until);
    await expect(repeats.locator("[data-planned-dates] li").first()).toBeVisible();
    const count = await repeats.locator("[data-planned-dates] li").count();
    expect(count).toBeGreaterThanOrEqual(5);
    if (width === 390) expect(await smallTouchTargets(page, { scope: "[data-event-drawer]", heightOnly: true })).toEqual([]);
    await expect(repeats.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
    await expect(repeats.getByText(/always at/)).toBeInViewport({ ratio: 1 });
    await shots(page, "u07-event-repeats", width);
    await repeats.getByRole("button", { name: "Done" }).click();
    await expect(screen.locator("[data-event-row=repeat]")).toContainText(`${count} dates`);
    const publish = screen.getByRole("button", { name: `Publish ${count} dates` }).filter({ visible: true });
    await expect(publish).toBeVisible();
    // The main buttons keep their drawn height on a phone, and every row says what is behind it.
    if (width === 390) expect((await publish.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(screen.locator("[data-event-row=place]")).toContainText("Not shown publicly");
    await expect(screen.locator("[data-event-row=linked]")).toContainText("Nothing yet");
    await expect(screen.locator("[data-event-row=posts]")).toContainText("Nothing yet");
    await shots(page, "u07-event-editor", width);
    await screen.getByRole("button", { name: `Publish ${count} dates` }).filter({ visible: true }).click();
    await page.waitForURL(/\/events\/[0-9a-f-]+$/);
    const id = page.url().split("/").at(-1)!;
    const listed = await (await page.request.get(`/api/workspaces/${tenant}/events/${id}/series`)).json();
    expect(listed.series.dates).toHaveLength(count);
    expect(listed.series.dates.every((date: { status: string }) => date.status === "published")).toBe(true);
    const event = await (await page.request.get(`/api/workspaces/${tenant}/events/${id}`)).json();
    expect(event).toMatchObject({ title: "Sunday gathering", location: "12 Main Street" });
    expect(errors).toEqual([]);
  });
}

test("typing while a slow save runs is kept and saved next", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/events/new`);
  let release: () => void = () => {}, saves = 0;
  const held = new Promise<void>((done) => { release = done; });
  await page.route(/\/events\/[0-9a-f-]+$/, async (route) => { if (route.request().method() === "PUT" && !saves++) await held; await route.fallback(); });
  const title = page.locator("#event-title");
  await title.fill("Youth");
  await expect.poll(() => saves).toBe(1);
  await title.pressSequentially(" night");
  release();
  await expect(page.locator("[data-event-builder]").getByText("Draft, saved").filter({ visible: true })).toBeVisible();
  await expect(title).toHaveValue("Youth night");
  await page.reload();
  await expect(title).toHaveValue("Youth night");
});

test("a repeating draft saves as it is typed, every date together, and stays a draft", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/events/new`);
  const screen = page.locator("[data-event-builder]"), title = page.locator("#event-title"), saved = screen.getByText("Draft, saved").filter({ visible: true });
  await title.fill("Prayer evening");
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]+\/edit$/);
  const id = page.url().split("/").at(-2)!;
  await screen.locator("[data-event-row=repeat]").click();
  await page.locator("[data-event-drawer=repeat]").getByText("Every week", { exact: true }).click();
  await pickDay(page, "#event-until", new Date(Date.now() + 30 * 86_400_000));
  await page.locator("[data-event-drawer=repeat]").getByRole("button", { name: "Done" }).click();
  await screen.getByRole("button", { name: "Back" }).filter({ visible: true }).click();
  await page.waitForURL(/\/events$/);
  await page.goto(`/workspaces/${tenant}/events/${id}/edit`);
  await expect(screen.locator("[data-event-row=repeat]")).toContainText("Every week");
  await title.fill("Prayer night");
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(title).toHaveValue("Prayer night");
  const series = (await (await page.request.get(`/api/workspaces/${tenant}/events/${id}/series`)).json()).series;
  expect(series.dates.length).toBeGreaterThanOrEqual(5);
  for (const date of series.dates) expect(await (await page.request.get(`/api/workspaces/${tenant}/events/${date.id}`)).json()).toMatchObject({ title: "Prayer night", status: "draft" });
});

test("the team's page, and a visitor answers one date", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const handle = `screens-${Date.now().toString(36)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await publishBio(page, tenant, handle);
  await page.setViewportSize({ width: 390, height: 844 });
  const id = crypto.randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 4 * 86_400_000;
  const send = async (method: "put" | "patch" | "post", path: string, data: object) => expect((await page.request[method](path, { headers: { origin }, data })).status(), path).toBe(200);
  await send("put", url, { version: 0, title: "Sunday gathering", description: "Worship and a shared meal.", timeZone: "Europe/Bucharest", capacity: 40, joinUrl: null, location: "12 Main Street",
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() });
  await send("patch", url, { action: "publish", version: 1 });
  await send("put", `${url}/public-page`, { listed: true, online: false, showLocation: true });
  await send("post", `${url}/series`, { version: 2, frequency: "weekly", until: new Date(start + 29 * 86_400_000).toISOString().slice(0, 10) });
  const slug = (await (await page.request.get(`${url}/public-page`)).json()).slug as string;
  // A cover, chosen in the editor's own drawer.
  await page.goto(`/workspaces/${tenant}/events/${id}/edit`);
  const art = Buffer.from((await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 675;
    const paint = canvas.getContext("2d")!;
    const sky = paint.createLinearGradient(0, 0, 0, 675); sky.addColorStop(0, "#f3d9b1"); sky.addColorStop(1, "#4f8f7a");
    paint.fillStyle = sky; paint.fillRect(0, 0, 1200, 675);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64");
  await expect(async () => {
    await page.locator("[data-event-cover]").click({ timeout: 2_000 });
    await expect(page.getByTestId("cover-zone")).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await page.getByTestId("cover-input").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: art });
  await expect(page.getByTestId("cover-image")).toBeVisible({ timeout: 60_000 });

  const context = await browser.newContext({ baseURL: origin, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const person = await context.newPage();
  await signIn(person);
  await person.goto(`/@${handle}/events/${slug}`);
  await expect(person.getByRole("heading", { name: "Sunday gathering" })).toBeVisible();
  await expect(person.getByRole("link", { name: /Directions|12 Main Street/ })).toBeVisible();
  const going = person.getByRole("button", { name: "Going", exact: true });
  await expect(going).toHaveAttribute("aria-pressed", "false");
  expect(await smallTouchTargets(person, { scope: "main", heightOnly: true })).toEqual([]);
  // The visitor sees the event's own picture, from our address.
  await expect.poll(() => person.getByTestId("public-cover").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  expect(await person.getByTestId("public-cover").getAttribute("src")).toBe(`/@${handle}/events/${slug}/cover`);
  // A picture that cannot be had, even one that fails before the page is live, leaves the drawn landscape and no hole.
  await person.route("**/events/*/cover", (route) => route.abort());
  await person.reload();
  await expect(person.getByTestId("public-cover")).toHaveCount(0);
  await expect(person.locator("[data-calm-cover]")).toBeVisible();
  await person.unroute("**/events/*/cover");
  await person.reload();
  await expect.poll(() => person.getByTestId("public-cover").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth).catch(() => 0)).toBeGreaterThan(0);
  // The answer buttons stay at the bottom of a phone.
  const docked = (await going.boundingBox())!;
  expect(docked.y + docked.height).toBeGreaterThan(844 - 90);
  expect(docked.y + docked.height).toBeLessThanOrEqual(844 - 8);
  await shots(person, "u07-event-visitor", 390);
  await expect(person.getByRole("button", { name: "Add to calendar" })).toBeVisible();
  await expect(person.getByRole("switch", { name: "Answer for all dates" })).not.toBeChecked();
  await going.click();
  // An answer given is said in the card, with Change beside it; the buttons come back only to change it.
  const row = person.locator("[data-answer-row]");
  await expect(row).toContainText("You’re going");
  await expect(going).toHaveCount(0);
  await person.setViewportSize({ width: 1440, height: 900 });
  // Nothing floats over the card on a computer.
  const shareBox = (await person.getByRole("button", { name: "Share" }).boundingBox())!, addBox = (await person.getByRole("button", { name: "Add to calendar" }).boundingBox())!;
  expect(shareBox.y + shareBox.height).toBeLessThanOrEqual(addBox.y);
  await shots(person, "u07-event-visitor", 1440);
  // A single event shows the visitor's own earlier answer after a reload too.
  const one = `/api/workspaces/${tenant}/events/${crypto.randomUUID()}`;
  await send("put", one, { version: 0, title: "Prayer breakfast", description: "", timeZone: "Europe/Bucharest", capacity: null, joinUrl: null, location: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() });
  await send("patch", one, { action: "publish", version: 1 });
  await send("put", `${one}/public-page`, { listed: true, online: false, showLocation: false });
  await person.goto(`/@${handle}/events/${(await (await page.request.get(`${one}/public-page`)).json()).slug as string}`);
  await person.getByRole("button", { name: "Not going" }).click();
  await expect(row).toContainText("You’re not going");
  await person.reload();
  await expect(row).toContainText("You’re not going");
  await row.getByRole("button", { name: "Change" }).click();
  await expect(person.getByRole("button", { name: "Not going" })).toHaveAttribute("aria-pressed", "true");
  await context.close();

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(`/workspaces/${tenant}/events/${id}`);
    const team = page.locator("[data-event-team]");
    await expect(team.getByText("Sunday gathering").filter({ visible: true }).last()).toBeInViewport();
    await expect(team.getByText(/^Every week,/)).toBeVisible();
    await expect(team.locator("[data-event-date-row]")).toHaveCount(5);
    await expect(team.getByText("1 of 40 going")).toBeVisible();
    if (width === 390) expect(await smallTouchTargets(page, { scope: "[data-event-team]", heightOnly: true })).toEqual([]);
    // Edit sits in the header on a computer and at the bottom on a phone.
    const edit = (await page.locator("[data-event-edit]").filter({ visible: true }).boundingBox())!;
    if (width === 1440) expect(edit.y).toBeLessThan(200); else expect(edit.y).toBeGreaterThan(700);
    await shots(page, "u07-event-team", width);
  }
  // Nobody has answered the second date yet: its guests page offers to share it.
  const dates = (await (await page.request.get(`${url}/series`)).json()).series.dates as { id: string }[];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/events/${dates[1].id}/roster`);
  await expect(page.getByRole("button", { name: "Share event" })).toBeVisible();
  // The title sits in the middle of the phone's header, the event under it.
  const words = (await page.locator("[data-builder-title]").boundingBox())!;
  expect(Math.abs(words.x + words.width / 2 - 195)).toBeLessThanOrEqual(4);
  await expect(page.locator("[data-guest-list-drawing]")).toBeVisible();
  await shots(page, "u07-event-guests-empty", 390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await shots(page, "u07-event-guests-empty", 1440);
  await page.goto(`/workspaces/${tenant}/events/${id}`);
  await page.locator("[data-event-edit]").filter({ visible: true }).click();
  await expect(page.locator("[data-event-builder] #event-title")).toHaveValue("Sunday gathering");
});
