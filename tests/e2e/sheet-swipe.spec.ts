import type { CDPSession } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Bottom sheets (founder, 22 and 23 Dec 2026): as tall as their content up to 80%, swipe down to close, scrolled content scrolls instead, and a half-filled form asks first.
// The gestures are real touch input (CDP), so the browser's own scrolling and click suppression take part.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function swipe(cdp: CDPSession, from: { x: number; y: number }, to: { x: number; y: number }, ms = 400) {
  const steps = 16, point = (i: number) => ({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let i = 1; i <= steps; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(i)] }); await new Promise((done) => setTimeout(done, ms / steps)); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
// Personal calendar's "New reminder" sheet is used as the generic bottom-sheet form fixture.
const addEvent = "New reminder";
/** The sheet once it has stopped moving. */
async function still(sheet: Locator) {
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((node) => node.getAnimations().filter((animation) => animation.playState === "running").length)).toBe(0);
  return (await sheet.boundingBox())!;
}
const down = (box: { x: number; y: number; width: number }, distance: number, inset = 14) =>
  [{ x: box.x + box.width / 2, y: box.y + inset }, { x: box.x + box.width / 2, y: box.y + inset + distance }] as const;

async function calendar(page: Page) {
  await signIn(page);
  await page.goto("/account/calendar");
  await expect(page.locator("[data-calendar-month]")).toBeVisible();
  return page.context().newCDPSession(page);
}

test("a short form sheet ends under its button, springs back from a short drag, closes on a swipe, and asks before losing what was typed", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await calendar(page), sheet = page.locator("[data-calendar-form]"), question = page.getByRole("alertdialog", { name: "Discard your changes?" });
  const open = async () => { await page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first().tap(); return still(sheet); };

  let box = await open();
  // Founder, 23 Dec 2026 (supersedes "bottom sheets open at 80%"): as tall as the content, up to 80%, and on the bottom edge.
  expect(box.height).toBeLessThan(844 * 0.8);
  expect(Math.round(box.y + box.height)).toBe(844);
  await swipe(cdp, ...down(box, 80), 800); // slow and short
  expect((await still(sheet)).y).toBeCloseTo(box.y, 0);
  await swipe(cdp, ...down(box, 420));
  await expect(sheet).toHaveCount(0);

  // Half-filled: the swipe, Escape, the X and the backdrop each ask; keeping leaves the text in place.
  box = await open();
  const title = sheet.getByRole("textbox", { name: "Reminder" });
  await title.fill("Synthetic coffee");
  for (const [way, dismiss] of [["swipe", () => swipe(cdp, ...down(box, 420))], ["escape", () => page.keyboard.press("Escape")],
    ["close", () => sheet.locator("[data-sheet-dismiss]").tap()], ["backdrop", () => page.touchscreen.tap(195, 40)]] as const) {
    await dismiss();
    await expect(question, way).toBeVisible();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, way).toEqual([]);
    await question.getByRole("button", { name: "Keep editing" }).tap();
    await expect(question, way).toHaveCount(0);
    await expect(title, way).toHaveValue("Synthetic coffee");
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
  const cdp = await calendar(page), sheet = page.locator("[data-calendar-form]");
  await page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first().tap();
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
  const cdp = await calendar(page), sheet = page.locator("[data-phone-switcher], [data-phone-account-sheet], [data-phone-page-sheet]");
  // A one-page screen's title is plain text, so the account drawer is opened by the picture.
  await page.getByRole("button", { name: "Your account", exact: true }).tap();
  const box = await still(sheet);
  // The personal drawer holds the ministries and the account rows: as tall as they are, still under the 80% a long one stops at.
  expect(box.height).toBeLessThan(844 * 0.8 - 20);
  await swipe(cdp, { x: 195, y: box.y + 90 }, { x: 195, y: box.y + 390 });
  await expect(sheet).toHaveCount(0);
});

test("nothing is asked about a field the app cleared or took away, and 'Keep editing' returns into the sheet", async ({ page }) => {
  test.setTimeout(180_000);
  await calendar(page);
  const sheet = page.locator("[data-calendar-form]"), question = page.getByRole("alertdialog");
  const open = async () => { await page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first().tap(); await still(sheet); };
  await open();
  const title = sheet.getByRole("textbox", { name: "Reminder" });
  await title.fill("Synthetic coffee");
  await page.keyboard.press("Escape");
  await question.getByRole("button", { name: "Keep editing" }).tap();
  await expect(question).toHaveCount(0);
  await expect.poll(() => sheet.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect.poll(() => sheet.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  // As after a successful send: the app empties the field itself (no input event).
  await title.evaluate((node: HTMLInputElement) => { node.value = ""; });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  // As after a step is left: the field is no longer on screen.
  await open();
  await title.fill("Synthetic coffee");
  await title.evaluate((node) => node.remove());
  await sheet.locator("[data-sheet-dismiss]").tap();
  await expect(sheet).toHaveCount(0);
});

test("a half-written reflection, which is not in a form, is asked about too", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await page.goto("/bible?v=KJV&ref=JHN.1");
  // Verse 1 runs over several lines and Playwright's own scroll can leave it under the top row, so open its actions without aiming at it.
  const openVerse = () => page.locator('[data-verse="1"]').first().dispatchEvent("click");
  await openVerse();
  const sheet = page.locator("[data-verse-actions]"), question = page.getByRole("alertdialog", { name: "Discard your changes?" });
  await sheet.locator("[data-verse-reflect]").tap();
  await sheet.locator("[data-reflection-input]").fill("Synthetic reflection");
  await sheet.locator("[data-sheet-dismiss]").tap();
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Keep editing" }).tap();
  await expect(question).toHaveCount(0);
  await expect(sheet.locator("[data-reflection-input]")).toHaveValue("Synthetic reflection");
  await page.keyboard.press("Escape");
  await question.getByRole("button", { name: "Discard" }).tap();
  await expect(sheet).toHaveCount(0);

  // Deleted or cancelled, there is nothing to lose.
  await openVerse();
  await sheet.locator("[data-verse-reflect]").tap();
  await sheet.locator("[data-reflection-input]").fill("Synthetic kept reflection");
  await sheet.getByRole("button", { name: "Save", exact: true }).tap();
  await sheet.getByRole("button", { name: "Delete note" }).tap();
  await expect(sheet.locator("[data-reflection-text]")).toHaveCount(0);
  await sheet.locator("[data-sheet-dismiss]").tap();
  await expect(question).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  await openVerse();
  await sheet.locator("[data-verse-reflect]").tap();
  await sheet.locator("[data-reflection-input]").fill("Synthetic dropped reflection");
  await sheet.getByRole("button", { name: "Cancel" }).tap();
  await sheet.locator("[data-sheet-dismiss]").tap();
  await expect(sheet).toHaveCount(0);
  await expect(question).toHaveCount(0);
});

test("a second finger during a pull puts the sheet back", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await calendar(page), sheet = page.locator("[data-calendar-form]");
  await page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first().tap();
  const box = await still(sheet), x = 195, y = box.y + 14;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + i * 20, id: 1 }] });
  await expect.poll(() => sheet.evaluate((node) => node.style.transform)).not.toBe("");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y + 100, id: 1 }, { x: 80, y: y + 100, id: 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => sheet.evaluate((node) => node.style.transform)).toBe("");
  await expect(sheet).toBeVisible();
});

test("pinch zoomed, a drag moves around the page and leaves the sheet alone", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await calendar(page), sheet = page.locator("[data-calendar-form]");
  await page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first().tap();
  const box = await still(sheet);
  await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
  await swipe(cdp, { x: 100, y: (box.y + 14) / 2 }, { x: 100, y: (box.y + 14) / 2 + 200 });
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((node) => node.style.transform)).toBe("");
});

test("on a small phone search and filters stay at 80%, and a long short-menu scrolls inside", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  const workspace = await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json();
  const sheet = page.locator("[data-slot='phone-sheet']");
  await page.goto(`/workspaces/${workspace.tenantId}/home`);
  await page.getByRole("banner").getByRole("button", { name: "Search" }).tap();
  expect(Math.round((await still(sheet)).height)).toBe(512);
  await page.goto(`/workspaces/${workspace.tenantId}/crm/people`);
  // While the page streams in, React holds a hidden copy of the list head for a moment: tap the button that is on screen.
  await page.locator("[data-phone-more]").filter({ visible: true }).tap();
  expect((await still(sheet)).height).toBeLessThanOrEqual(512);
});

test("a tap while a swiped sheet is still sliding away leaves no closed sheet behind", async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await calendar(page), sheet = page.locator("[data-calendar-form]");
  const add = page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first();
  const where = (await add.boundingBox())!;
  for (const wait of [40, 100, 160, 220]) {
    await add.tap();
    const box = await still(sheet);
    await swipe(cdp, ...down(box, 420), 160);
    await page.waitForTimeout(wait);
    await page.touchscreen.tap(where.x + where.width / 2, where.y + where.height / 2);
    // Closed means gone: a sheet left mounted would block the button for good.
    await page.waitForTimeout(1200);
    if (await sheet.count() && (await sheet.getAttribute("data-state")) === "open") await page.keyboard.press("Escape");
    await expect(sheet, `tap ${wait} ms after the swipe`).toHaveCount(0);
  }
});

test("a desktop bottom sheet keeps its own height", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await calendar(page);
  await page.getByRole("button", { name: addEvent, exact: true }).filter({ visible: true }).first().click();
  expect((await still(page.locator("[data-calendar-form]"))).height).toBeLessThan(900 * 0.7);
});
