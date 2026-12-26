import { mkdir, readFile } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Book a meeting, the visitor's side: the block on the public page, the steps with the code screen, then move and cancel by the signed link. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
const zone = "America/New_York";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: zone });
const shots = process.env.HARVEST_E2E_SHOTS ?? "docs/screenshots/bookings-visitor";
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
const code = async (email: string) => {
  let found = "";
  await expect.poll(async () => {
    const mails = (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.booking-codes`, "utf8").catch(() => "")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string; code: string });
    found = mails.filter((mail) => mail.to === email).at(-1)?.code ?? "";
    return found.length;
  }).toBe(6);
  return found;
};

test("a visitor books, moves and cancels a meeting", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  const stamp = Date.now().toString(36), handle = `meet-${stamp}`, headers = { origin };
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" }, timeout: 120_000 })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  expect((await owner.request.put("/api/account/profile", { headers, data: { name: "Daniel Park", locale: null, cityRegion: null }, timeout: 120_000 })).status()).toBe(200);
  const free = [{ from: "09:00", to: "12:00" }, { from: "14:00", to: "16:30" }];
  expect((await owner.request.put(`${api}/booking/me`, { headers, data: { offered: true, timeZone: zone, hours: [[], free, free, free, [], [], []], hideBusy: true, videoProvider: "google_meet", videoLink: "https://meet.google.com/abc-defg-hij", waitingRoomSeen: true }, timeout: 120_000 })).status()).toBe(200);
  // The drawing's January 2027: the first free day is the 5th.
  expect((await owner.request.post(`${api}/booking/days-off`, { headers, data: { from: "2026-12-24", to: "2027-01-04", label: "Christmas" } })).status()).toBeLessThan(300);
  const shared = { address: "", directions: "", breakMinutes: 0, noticeHours: 0, maxPerDay: 8, emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true };
  const made: { id: string }[] = [];
  for (const one of [{ name: "Talk and pray", minutes: 30, place: "in_person", address: "Grace Church, 12 Garden Street" }, { name: "A phone call", minutes: 15, place: "phone" }, { name: "Before your baptism", minutes: 45, place: "video" }])
    made.push(await (await owner.request.post(`${api}/booking/kinds`, { headers, data: { ...shared, ...one }, timeout: 120_000 })).json() as { id: string });
  const kind = made[0];
  const owned = await (await owner.request.get(`${api}/link-in-bio`, { timeout: 120_000 })).json();
  const saved = await owner.request.put(`${api}/link-in-bio`, { headers, data: { version: owned.version, handle, definition: { ...owned.draft, name: "Grace Church", cover: false,
    blocks: [{ type: "booking", id: "meet0001", hidden: false, tab: owned.draft.tabs?.[0]?.id ?? "home", title: "", kinds: [] }] } } });
  expect(saved.status(), await saved.text()).toBe(200);
  // A page is published with its picture.
  await owner.goto(`/workspaces/${tenant}/link-in-bio`, { timeout: 120_000 });
  await owner.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await owner.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await owner.getByRole("button", { name: "Use picture" }).click();
  await expect(owner.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  // The block's own controls in the page builder, as drawn.
  await owner.goto(`/workspaces/${tenant}/link-in-bio`, { timeout: 120_000 });
  await expect(async () => { await owner.getByText("Book a meeting").first().click(); await expect(owner.getByRole("radiogroup", { name: "How it looks" })).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  await check(owner, "block-settings");
  const now = await (await owner.request.get(`${api}/link-in-bio`)).json() as { version: number };
  const published = await owner.request.post(`${api}/link-in-bio/publication`, { headers, data: { action: "publish", version: now.version }, timeout: 120_000 });
  expect(published.status(), await published.text()).toBe(200);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": `10.77.${Math.floor(Math.random() * 250)}.7` } });
  const visitor = await context.newPage();
  visitor.on("pageerror", (error) => errors.push(error.message));
  await visitor.goto(`/@${handle}`, { timeout: 120_000 });
  const block = visitor.locator("[data-bio-booking]");
  await expect(block).toContainText("Talk and pray");
  await expect(block).toContainText("Meet with Daniel Park");
  await check(visitor, "block");
  // No answer is said and can be tried again: never "not available", never "no free times".
  const lost = visitor.locator("[data-booking-flow]");
  const down = { offer: true, slots: true };
  await visitor.route("**/booking", (route) => (down.offer ? route.abort() : route.continue()));
  await visitor.route("**/booking/slots?**", (route) => (down.slots ? route.abort() : route.continue()));
  await expect(async () => { await block.locator("[data-bio-kind]").first().click(); await expect(lost).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  await expect(lost.locator("[data-booking-lost]")).toContainText("Couldn't load the times.");
  down.offer = false;
  await lost.getByRole("button", { name: "Try again" }).click();
  await expect(lost.locator("[data-slot-failed]")).toContainText("Couldn't load the times.", { timeout: 90_000 });
  down.slots = false;
  await lost.getByRole("button", { name: "Try again" }).click();
  await expect(lost.locator("[data-slot-times] button").first()).toBeVisible({ timeout: 90_000 });
  await visitor.keyboard.press("Escape");
  await expect(lost).toHaveCount(0);
  // A phone meeting needs a number with digits in it.
  const phone = visitor.locator("[data-booking-flow]");
  await expect(async () => { await block.locator("[data-bio-kind]").nth(1).click(); await expect(phone).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  await phone.locator("[data-slot-times] button").first().click({ timeout: 90_000 });
  await phone.locator("[data-booking-next]").click();
  await phone.getByLabel("Your name").fill("Jonas Olsen");
  await phone.getByLabel("Email").fill(`jonas-${stamp}@example.org`);
  await phone.getByLabel("Phone number").fill("call me");
  await expect(phone.locator("[data-booking-submit]")).toBeDisabled();
  await phone.getByLabel("Phone number").fill("(555) 010-0142");
  await expect(phone.locator("[data-booking-submit]")).toBeEnabled();
  await visitor.keyboard.press("Escape");
  await visitor.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(phone).toHaveCount(0);
  await expect(async () => { await block.locator("[data-bio-kind]").first().click(); await expect(visitor.locator("[data-booking-flow]")).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  const flow = visitor.locator("[data-booking-flow]");
  await expect(flow.locator("[data-slot-times] button").first()).toBeVisible({ timeout: 90_000 });
  await check(visitor, "day");
  // Narrow phones: all seven days are inside the calendar's card.
  for (const width of [360, 375]) {
    await visitor.setViewportSize({ width, height: 800 });
    await expect.poll(() => flow.locator("[data-slot-card]").evaluate((card) => Math.max(...[...card.querySelectorAll("td")].map((cell) => cell.getBoundingClientRect().right)) <= card.getBoundingClientRect().right + 0.5), { message: `calendar at ${width}` }).toBe(true);
  }
  await visitor.screenshot({ path: `${shots}/day-375.png` });
  await visitor.setViewportSize({ width: 390, height: 844 });
  const times = flow.locator("[data-slot-times] button");
  await times.first().click();
  await flow.locator("[data-booking-next]").click();
  const email = `maya-${stamp}@example.org`;
  await flow.getByLabel("Your name").fill("Maya Reed");
  await flow.getByLabel("Email").fill(email);
  await check(visitor, "who");
  // Typed details are not thrown away without asking.
  await visitor.keyboard.press("Escape");
  await expect(visitor.getByRole("alertdialog")).toContainText("Discard your changes?");
  await visitor.getByRole("alertdialog").getByRole("button", { name: "Keep editing" }).click();
  await expect(flow.getByLabel("Email")).toHaveValue(email);
  await flow.getByLabel(/What would you like/).fill("We moved here in autumn and would love to get to know the church.");
  await flow.locator("[data-booking-submit]").click();
  await expect(visitor.locator("[data-sign-in-step=code]")).toBeVisible({ timeout: 90_000 });
  await check(visitor, "code");
  // Back, another time with the same address: the old time is let go and the same code still works.
  await visitor.locator("[data-sign-in-step=code]").getByRole("button", { name: "Back" }).first().click();
  await flow.getByRole("button", { name: "Back" }).first().click();
  await times.nth(1).click();
  await flow.locator("[data-booking-next]").click();
  await flow.locator("[data-booking-submit]").click();
  await expect(visitor.locator("[data-sign-in-step=code]")).toBeVisible({ timeout: 90_000 });
  // A corrected address at the same time, and the request is lost on the way: trying again is not told the time is taken.
  await visitor.locator("[data-sign-in-step=code]").getByRole("button", { name: "Back" }).first().click();
  await flow.getByLabel("Email").fill(`lost-${stamp}@example.org`);
  await visitor.route("**/booking/hold", (route) => route.abort(), { times: 1 });
  await flow.locator("[data-booking-submit]").click();
  await expect(flow.getByRole("alert")).toContainText("Something went wrong");
  await flow.locator("[data-booking-submit]").click();
  await expect(visitor.locator("[data-sign-in-step=code]")).toBeVisible({ timeout: 90_000 });
  // Back again, another time and a corrected address: the booking is for those.
  await visitor.locator("[data-sign-in-step=code]").getByRole("button", { name: "Back" }).first().click();
  await flow.getByRole("button", { name: "Back" }).first().click();
  await times.nth(2).click();
  const chosen = (await times.nth(2).innerText()).trim();
  await flow.locator("[data-booking-next]").click();
  const corrected = `maya.reed-${stamp}@example.org`;
  await flow.getByLabel("Email").fill(corrected);
  await flow.locator("[data-booking-submit]").click();
  await expect(visitor.locator("[data-sign-in-step=code]")).toBeVisible({ timeout: 90_000 });
  const sent = await code(corrected);
  await visitor.getByLabel("Six-digit code").fill(sent === "000000" ? "111111" : "000000");
  await expect(visitor.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
  await visitor.getByLabel("Six-digit code").fill(sent);
  await expect(visitor.locator("[data-booking-done]")).toBeVisible({ timeout: 90_000 });
  await expect(visitor.locator("[data-booking-done]")).toContainText(`${chosen.replace(/ [AP]M$/, "")}`);
  // Sending is off: the page says nothing was emailed, and offers the calendar file and the link.
  await expect(visitor.locator("[data-booking-emailed]")).toHaveCount(0);
  await check(visitor, "done");
  const manage = await visitor.getByRole("link", { name: "Move or cancel" }).getAttribute("href");
  expect(manage).toMatch(/^\/booking\//);

  await visitor.goto(manage!, { timeout: 120_000 });
  await expect(visitor.locator("[data-booking-manage=booked]")).toBeVisible();
  await check(visitor, "manage");
  await visitor.locator("[data-booking-another]").click();
  await visitor.locator("[data-slot-times] button").first().click();
  await visitor.locator("[data-booking-move-save]").click();
  await expect(visitor.getByText("Meeting moved.")).toBeVisible({ timeout: 90_000 });
  await expect.poll(() => visitor.url()).not.toContain(manage!);
  const moved = visitor.url();
  // A computer: the three columns of the drawing.
  await visitor.setViewportSize({ width: 1440, height: 900 });
  await visitor.goto(`/@${handle}`, { timeout: 120_000 });
  await expect(async () => { await visitor.locator("[data-bio-kind]").first().click(); await expect(flow).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  await expect(flow.locator("[data-slot-times] button").first()).toBeVisible({ timeout: 90_000 });
  await flow.locator("[data-slot-times] button").nth(2).click();
  await check(visitor, "desktop-day");
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.goBack();
  await visitor.goto(moved, { timeout: 120_000 });
  await visitor.locator("[data-booking-cancel]").click();
  await visitor.getByRole("alertdialog").getByRole("button", { name: "Cancel the meeting" }).click();
  await expect(visitor.locator("[data-booking-manage=cancelled]")).toBeVisible({ timeout: 90_000 });
  // The team sees it as cancelled.
  const cancelled = await (await owner.request.get(`${api}/booking/bookings?tab=cancelled`)).json() as { items: { name: string }[] };
  expect(cancelled.items.map((item) => item.name)).toEqual(["Maya Reed"]);
  expect(kind.id).toBeTruthy();
  expect(errors).toEqual([]);
  await context.close();
});
