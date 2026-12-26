import { mkdir, readFile } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Book a meeting, the visitor's side: the block on the public page, the steps with the code screen, then move and cancel by the signed link. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "docs/screenshots/bookings-visitor";
async function check(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`).toBe(true);
  await page.screenshot({ path: `${shots}/${name}.png`, animations: "disabled" });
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
  const hours = Array.from({ length: 7 }, () => [{ from: "09:00", to: "17:00" }]);
  expect((await owner.request.put(`${api}/booking/me`, { headers, data: { offered: true, timeZone: "UTC", hours, hideBusy: true, videoProvider: null, videoLink: null, waitingRoomSeen: false }, timeout: 120_000 })).status()).toBe(200);
  const kind = await (await owner.request.post(`${api}/booking/kinds`, { headers, data: { name: "Talk and pray", minutes: 30, place: "in_person", address: "12 Garden Street", directions: "", breakMinutes: 0, noticeHours: 0, maxPerDay: 8,
    emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true }, timeout: 120_000 })).json() as { id: string };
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
  const now = await (await owner.request.get(`${api}/link-in-bio`)).json() as { version: number };
  const published = await owner.request.post(`${api}/link-in-bio/publication`, { headers, data: { action: "publish", version: now.version }, timeout: 120_000 });
  expect(published.status(), await published.text()).toBe(200);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": `10.77.${Math.floor(Math.random() * 250)}.7` } });
  const visitor = await context.newPage();
  visitor.on("pageerror", (error) => errors.push(error.message));
  await visitor.goto(`/@${handle}`, { timeout: 120_000 });
  const block = visitor.locator("[data-bio-booking]");
  await expect(block).toContainText("Talk and pray");
  // The owner gave no name: the meeting is with the ministry.
  await expect(block).toContainText("Meet with Grace Church");
  await check(visitor, "block");
  await expect(async () => { await block.locator("[data-bio-kind]").first().click(); await expect(visitor.locator("[data-booking-flow]")).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  const flow = visitor.locator("[data-booking-flow]");
  await expect(flow.locator("[data-slot-times] button").first()).toBeVisible({ timeout: 90_000 });
  await check(visitor, "day");
  await flow.locator("[data-slot-times] button").last().click();
  await flow.locator("[data-booking-next]").click();
  const email = `maya-${stamp}@example.org`;
  await flow.getByLabel("Your name").fill("Maya Reed");
  await flow.getByLabel("Email").fill(email);
  await check(visitor, "who");
  await flow.locator("[data-booking-submit]").click();
  await expect(visitor.locator("[data-sign-in-step=code]")).toBeVisible({ timeout: 90_000 });
  await check(visitor, "code");
  const sent = await code(email);
  await visitor.getByLabel("Six-digit code").fill(sent === "000000" ? "111111" : "000000");
  await expect(visitor.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
  await visitor.getByLabel("Six-digit code").fill(sent);
  await expect(visitor.locator("[data-booking-done]")).toBeVisible({ timeout: 90_000 });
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
