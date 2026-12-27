import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test, type Browser, type Page } from "./helpers/test";

// Onboarding (founder, 26 Dec 2026): a person gives their own picture at the name step, and the screens move with a sideways swipe.
// Synthetic people only. The finger is real touch input in Chromium; WebKit cannot be dragged by Playwright, so there the same touch events are made in the page.
test.use({ actionTimeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";

async function visitor(browser: Browser, width: number, motion: "reduce" | "no-preference" = "reduce", scheme: "light" | "dark" = "light") {
  const context = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: true, reducedMotion: motion, colorScheme: scheme });
  const page = await context.newPage(), email = `swipe-${randomUUID().slice(0, 8)}@example.test`;
  const [a, b, c] = createHash("sha256").update(email).digest();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
  return { context, page, email };
}
async function code(email: string) {
  let found = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    found = lines.map((line) => JSON.parse(line) as { to: string; text: string }).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return found.length;
  }).toBe(6);
  return found;
}

type Point = { x: number; y: number };
/** One finger from `from` to `to`; `hold` leaves it down, to look at the screen under it. */
async function drag(page: Page, from: Point, to: Point, { ms = 250, hold = false } = {}) {
  const steps = 10, at = (i: number) => ({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
  if (page.context().browser()!.browserType().name() === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    for (let i = 1; i <= steps; i += 1) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [at(i)] }); await page.waitForTimeout(ms / steps); }
    if (!hold) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    return;
  }
  await page.evaluate(async ({ from, points, ms, hold }) => {
    const target = document.elementFromPoint(from.x, from.y)!;
    const send = (type: string, point: { x: number; y: number }) => {
      const finger = { clientX: point.x, clientY: point.y, target }, event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [finger] });
      Object.defineProperty(event, "changedTouches", { value: [finger] });
      target.dispatchEvent(event);
    };
    send("touchstart", from);
    for (const point of points) { await new Promise((done) => setTimeout(done, ms / points.length)); send("touchmove", point); }
    if (!hold) send("touchend", points.at(-1)!);
  }, { from, points: Array.from({ length: steps }, (_, i) => at(i + 1)), ms, hold });
}
const screen = (page: Page, step: string) => page.locator(`[data-onboarding="${step}"]`);
/** A swipe across the middle of the page: `left` goes on, `right` goes back (in a language read left to right). */
async function swipe(page: Page, way: "left" | "right", { y = 140, distance = 220 } = {}) {
  const width = page.viewportSize()!.width, from = way === "left" ? width - 50 : 50;
  await drag(page, { x: from, y }, { x: way === "left" ? from - distance : from + distance, y });
  await page.waitForTimeout(350);
}
const heading = (page: Page) => page.locator("[data-onboarding] h1");
const picture = async (color: string) => sharp({ create: { width: 640, height: 480, channels: 3, background: color } }).jpeg().toBuffer();
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function signInToProfile(page: Page, email: string) {
  await expect(screen(page, "email")).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Six-digit code").fill(await code(email));
  await expect(screen(page, "profile")).toBeVisible();
}
async function givePicture(page: Page, color: string) {
  await page.locator(".ob-face input[type=file]").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: await picture(color) });
  await page.getByRole("button", { name: "Use picture" }).click();
}

for (const width of [360, 390]) {
  test(`a ministry at ${width}: swipes through the pages and questions, forward only where Next would work, and keeps the picture`, async ({ browser }) => {
    test.setTimeout(600_000);
    await mkdir(shots, { recursive: true });
    const { context, page, email } = await visitor(browser, width, "no-preference", width === 390 ? "light" : "dark");
    const shot = (name: string) => page.screenshot({ path: `${shots}/onboarding-${name}-${width}-${width === 390 ? "light" : "dark"}.png`, animations: "disabled" });
    try {
      await page.goto("/welcome");
      await expect(page.locator("[data-onboarding='welcome'][data-ready]")).toBeVisible();
      await page.getByRole("button", { name: /For my ministry/ }).click();
      await expect(screen(page, "tour")).toBeVisible();
      const first = await heading(page).textContent();

      // The page follows the finger before it is let go.
      await drag(page, { x: width - 50, y: 200 }, { x: width - 130, y: 204 }, { hold: true });
      await expect.poll(() => page.locator(".ob-screen").evaluate((node) => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41)).toBeLessThan(-40);
      await page.reload();
      await expect(screen(page, "tour")).toBeVisible();

      // A short drag, a mostly-downward one and one from the screen's edge change nothing.
      await swipe(page, "left", { distance: 30 });
      await drag(page, { x: 200, y: 300 }, { x: 150, y: 520 }, { ms: 200 });
      await drag(page, { x: width - 8, y: 200 }, { x: width - 260, y: 200 });
      await page.waitForTimeout(350);
      await expect(heading(page)).toHaveText(first!);
      // One swipe, one page; a second swipe made while the page is still arriving does not count twice.
      await drag(page, { x: width - 50, y: 140 }, { x: width - 270, y: 140 }, { ms: 80 });
      await drag(page, { x: width - 50, y: 140 }, { x: width - 270, y: 140 }, { ms: 40 });
      await page.waitForTimeout(600);
      await expect(page.locator(".ob-dots [data-on]")).toHaveCount(1);
      expect(await page.locator(".ob-dots span").evaluateAll((dots) => dots.findIndex((dot) => dot.hasAttribute("data-on")))).toBe(1);
      await swipe(page, "right");
      await expect(heading(page)).toHaveText(first!);
      // In a right-to-left language the next page lies the other way.
      await page.locator(".ob-screen").evaluate((node) => node.setAttribute("dir", "rtl"));
      await swipe(page, "right");
      await expect(heading(page)).not.toHaveText(first!);
      await page.locator(".ob-screen").evaluate((node) => node.removeAttribute("dir"));
      for (let turn = 0; turn < 8 && await screen(page, "tour").count(); turn += 1) await swipe(page, "left");

      // Email: nothing typed, so a swipe forward stays and puts the cursor where it is missing.
      await expect(screen(page, "email")).toBeVisible();
      await swipe(page, "left", { y: 620 });
      await expect(screen(page, "email")).toBeVisible();
      await expect(page.getByLabel("Email address")).toBeFocused();
      await signInToProfile(page, email);

      // The name step: a swipe without a name stays; a picture is added, cropped and kept.
      await swipe(page, "left", { y: 600 });
      await expect(screen(page, "profile")).toBeVisible();
      await expect(page.getByLabel("Name")).toBeFocused();
      await shot("profile-empty");
      await givePicture(page, "#2563eb");
      const face = page.locator(".ob-face img");
      await expect(face).toHaveAttribute("src", /^\/api\/account\/photo\//);
      await expect.poll(() => face.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);
      await page.getByLabel("Name").fill("Ana Mendes");
      await shot("profile-picture");
      // A drag that starts in a field is the field's.
      const field = (await page.getByLabel("Name").boundingBox())!;
      await drag(page, { x: field.x + field.width - 30, y: field.y + field.height / 2 }, { x: field.x + 20, y: field.y + field.height / 2 });
      await page.waitForTimeout(350);
      await expect(screen(page, "profile")).toBeVisible();
      await page.reload();
      await expect(face).toHaveAttribute("src", /^\/api\/account\/photo\//);
      await expect(page.getByLabel("Name")).toHaveValue("Ana Mendes");
      await swipe(page, "left", { y: 600 });

      // Type and goal: forward only once something is chosen; back always.
      await expect(screen(page, "type")).toBeVisible();
      await swipe(page, "left", { y: 90 });
      await expect(screen(page, "type")).toBeVisible();
      await swipe(page, "right", { y: 90 });
      await expect(screen(page, "profile")).toBeVisible();
      await expect(face).toBeVisible();
      await swipe(page, "left", { y: 600 });
      await page.getByRole("radio").first().click();
      await shot("type");
      await swipe(page, "left", { y: 90 });
      await expect(screen(page, "goal")).toBeVisible();
      await page.getByRole("radio").first().click();
      await swipe(page, "left", { y: 90 });
      await expect(screen(page, "name")).toBeVisible();
      await swipe(page, "left", { y: 600 });
      await expect(screen(page, "name")).toBeVisible();
      await page.getByLabel("Ministry name").or(page.locator("#ob-org")).first().fill(`Synthetic Swipe Church ${width}`);
      await expect(page.locator("[data-onboarding='name'] .ob-main")).toBeEnabled();
      await swipe(page, "left", { y: 600 });
      await expect(screen(page, "plan")).toBeVisible();
      // The plan's button makes the ministry; a swipe never does.
      await swipe(page, "left", { y: 120 });
      await page.waitForTimeout(800);
      await expect(screen(page, "plan")).toBeVisible();
      expect(await (await page.request.get("/api/workspaces")).json()).toHaveLength(0);
      expect(await sideways(page)).toBe(0);
      await shot("plan");
      await swipe(page, "right", { y: 120 });
      await expect(screen(page, "name")).toBeVisible();
    } finally { await context.close(); }
  });
}

test("a person: a picture that fails says so with Try again and never holds the step; it shows in the app afterwards", async ({ browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const { context, page, email } = await visitor(browser, 390, "reduce", "dark");
  try {
    await page.goto("/welcome");
    await expect(page.locator("[data-onboarding='welcome'][data-ready]")).toBeVisible();
    await page.getByRole("button", { name: /For me/ }).click();
    for (let turn = 0; turn < 8 && await screen(page, "tour").count(); turn += 1) await swipe(page, "left");
    await signInToProfile(page, email);
    await page.getByLabel("Name").fill("Ion Test");
    await page.route("**/api/account/photo", (route) => route.abort(), { times: 1 });
    await givePicture(page, "#16a34a");
    await expect(page.locator(".ob-face").getByRole("alert")).toContainText("Could not save the picture.");
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
    // The message and its button stand clear of the name field.
    const [again, name] = await Promise.all([page.locator(".ob-face").getByRole("button", { name: "Try again" }).boundingBox(), page.locator(".ob-field").first().boundingBox()]);
    expect(again!.y + again!.height).toBeLessThanOrEqual(name!.y);
    await page.screenshot({ path: `${shots}/onboarding-profile-failed-390-dark.png`, animations: "disabled" });
    await page.locator(".ob-face").getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".ob-face img")).toHaveAttribute("src", /^\/api\/account\/photo\//);
    // Remove, then choose again: Continue waits for a picture still on its way.
    await page.locator(".ob-face [data-image-change]").click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.locator(".ob-face img")).toHaveCount(0);
    await page.route("**/api/account/photo", async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); }, { times: 1 });
    await givePicture(page, "#dc2626");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(/\/account\/welcome/);
    const profile = await (await page.request.get("/api/account/profile")).json() as { image: string | null };
    expect(profile.image).toMatch(/^\/api\/account\/photo\//);
    // Shown right away in the header, in the account menu and on the profile.
    const mine = () => page.locator(`img[src="${profile.image}"]`).filter({ visible: true }).first();
    await expect(mine()).toBeVisible();
    await page.goto("/account/events");
    await expect(page.locator("[data-free-account]").filter({ visible: true }).locator(`img[src="${profile.image}"]`)).toBeVisible();
    await page.locator("[data-free-account]").filter({ visible: true }).first().click();
    await expect(page.getByRole("dialog").locator(`img[src="${profile.image}"]`).first()).toBeVisible();
    await page.goto("/account/profile");
    await expect(mine()).toBeVisible();
  } finally { await context.close(); }
});
