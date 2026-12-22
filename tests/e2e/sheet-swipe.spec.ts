import type { CDPSession } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Locator, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Bottom sheets (founder, 22 Dec 2026): 80% high, swipe down to close, scrolled content scrolls instead, and a half-filled form asks first.
// The gestures are real touch input (CDP), so the browser's own scrolling and click suppression take part.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function swipe(cdp: CDPSession, from: { x: number; y: number }, to: { x: number; y: number }, ms = 400) {
  const steps = 16, point = (i: number) => ({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let i = 1; i <= steps; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(i)] }); await new Promise((done) => setTimeout(done, ms / steps)); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** The sheet once it has stopped moving. */
async function still(sheet: Locator) {
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((node) => node.getAnimations().filter((animation) => animation.playState === "running").length)).toBe(0);
  return (await sheet.boundingBox())!;
}
const down = (box: { x: number; y: number; width: number }, distance: number, inset = 14) =>
  [{ x: box.x + box.width / 2, y: box.y + inset }, { x: box.x + box.width / 2, y: box.y + inset + distance }] as const;

async function prayers(page: Page) {
  await signIn(page);
  await page.goto("/account/prayer");
  await expect(page.getByRole("heading", { level: 1, name: "Prayer" })).toBeVisible();
  return page.context().newCDPSession(page);
}

test("a form sheet opens at 80%, springs back from a short drag, closes on a swipe, and asks before losing what was typed", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await prayers(page), sheet = page.locator("[data-prayer-form]"), question = page.getByRole("alertdialog", { name: "Discard your changes?" });
  const open = async () => { await page.getByRole("button", { name: "New prayer" }).tap(); return still(sheet); };

  let box = await open();
  expect(Math.round(box.height)).toBe(Math.round(844 * 0.8));
  await swipe(cdp, ...down(box, 80), 800); // slow and short
  expect((await still(sheet)).y).toBeCloseTo(box.y, 0);
  await swipe(cdp, ...down(box, 420));
  await expect(sheet).toHaveCount(0);

  // Half-filled: the swipe, Escape, the X and the backdrop each ask; keeping leaves the text in place.
  box = await open();
  const title = sheet.getByRole("textbox", { name: "Prayer for" });
  await title.fill("Synthetic healing");
  for (const [way, dismiss] of [["swipe", () => swipe(cdp, ...down(box, 420))], ["escape", () => page.keyboard.press("Escape")],
    ["close", () => sheet.locator("[data-sheet-dismiss]").tap()], ["backdrop", () => page.touchscreen.tap(195, 40)]] as const) {
    await dismiss();
    await expect(question, way).toBeVisible();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, way).toEqual([]);
    await question.getByRole("button", { name: "Keep editing" }).tap();
    await expect(question, way).toHaveCount(0);
    await expect(title, way).toHaveValue("Synthetic healing");
    expect((await still(sheet)).y, way).toBeCloseTo(box.y, 0);
  }
  await page.screenshot({ path: "audit-shots/drawer-form-390-light.png" });
  await page.keyboard.press("Escape");
  await question.getByRole("button", { name: "Discard" }).tap();
  await expect(sheet).toHaveCount(0);

  // Emptied again is nothing to lose.
  await open();
  await title.fill("x"); await title.fill("");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("content that is scrolled scrolls instead of closing, and the grip still closes", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await prayers(page), sheet = page.locator("[data-prayer-form]");
  await page.getByRole("button", { name: "New prayer" }).tap();
  await still(sheet);
  // Make the sheet's content longer than the sheet, then scroll it down.
  await sheet.evaluate((node) => { const filler = document.createElement("div"); filler.style.cssText = "height:900px;flex-shrink:0"; node.append(filler); node.scrollTop = 300; });
  const box = await still(sheet), middle = { x: 195, y: box.y + 300 };
  await swipe(cdp, middle, { x: 195, y: middle.y + 250 });
  await expect.poll(() => sheet.evaluate((node) => node.scrollTop)).toBeLessThan(300);
  await expect(sheet).toBeVisible();
  await sheet.evaluate((node) => { node.scrollTop = 300; });
  // A sideways drag is not a close either (kept short: a long one is the browser's own back gesture).
  await swipe(cdp, { x: 150, y: box.y + 200 }, { x: 230, y: box.y + 220 });
  await expect(sheet).toBeVisible();
  await swipe(cdp, ...down(box, 420));
  await expect(sheet).toHaveCount(0);
});

test("a short menu is as tall as its rows and closes on a swipe from its content", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await prayers(page), sheet = page.locator("[data-phone-switcher], [data-phone-account-sheet], [data-phone-page-sheet]");
  await page.getByRole("button", { name: /switch account/i }).tap();
  const box = await still(sheet);
  expect(box.height).toBeLessThan(844 * 0.7);
  await swipe(cdp, { x: 195, y: box.y + 90 }, { x: 195, y: box.y + 390 });
  await expect(sheet).toHaveCount(0);
});
