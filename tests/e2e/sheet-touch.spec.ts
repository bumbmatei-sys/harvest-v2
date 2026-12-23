import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A menu sheet opens as soon as the finger goes down, under that finger. The release of that same touch must not close it, nor choose a row.
// Playwright's tap() sends no real touch, so these go through the browser's touch events.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", actionTimeout: 30_000 });
const holds = [40, 90, 200];

async function touch(page: Page, x: number, y: number, hold: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(hold);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  // Long enough for the click the browser makes from a touch.
  await page.waitForTimeout(300);
  await cdp.detach();
}

test("a touch that opens a menu sheet leaves it open and chooses nothing; a new touch closes it or chooses", async ({ page }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Touch Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter`;
  const audience = ((await (await page.request.post(`${api}/audiences`, { headers: { origin }, data: { name: "Everyone" } })).json()) as { id: string }).id;
  for (let n = 1; n <= 8; n++) expect((await page.request.post(`${api}/lists`, { headers: { origin }, data: { audienceId: audience, name: `Synthetic list ${n}` } })).ok()).toBe(true);
  const list = `/workspaces/${tenant}/newsletter/audience`;
  await page.goto(list);
  const triggers = page.getByRole("button", { name: /^Actions for Synthetic list/ });
  await expect(triggers).toHaveCount(8, { timeout: 120_000 });
  const sheet = page.locator("[data-sheet-menu]"), rename = page.getByRole("dialog", { name: "Rename list" });
  const live = () => expect.poll(() => triggers.first().evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  await live();

  // A row high on the screen (the release lands on the shaded background) and one low (it lands on the sheet, its close button or a row).
  const middle = async (n: number, at: "top" | "bottom" | "title") => {
    const trigger = triggers.nth(n);
    await trigger.evaluate((el, where) => {
      el.scrollIntoView({ block: where === "bottom" ? "end" : "start" });
      if (where === "title") window.scrollBy(0, -(window.innerHeight * 0.55));
    }, at);
    const box = (await trigger.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  for (const [n, at] of [[0, "top"], [7, "bottom"], [6, "title"]] as const) {
    for (const hold of holds) {
      const point = await middle(n, at);
      await touch(page, point.x, point.y, hold);
      await expect(sheet, `${at}, held ${hold} ms`).toBeVisible();
      await expect(rename).toBeHidden();
      // A touch that begins on the background closes it.
      await touch(page, 195, 30, hold);
      await expect(sheet).toBeHidden();
    }
  }

  // The close button and a row answer a new touch.
  let point = await middle(0, "top");
  await touch(page, point.x, point.y, 90);
  const close = (await sheet.getByRole("button", { name: "Back" }).boundingBox())!;
  await touch(page, close.x + close.width / 2, close.y + close.height / 2, 90);
  await expect(sheet).toBeHidden();
  point = await middle(0, "top");
  await touch(page, point.x, point.y, 90);
  const row = (await sheet.getByRole("menuitem").first().boundingBox())!;
  await touch(page, row.x + row.width / 2, row.y + row.height / 2, 90);
  await expect(rename).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rename).toBeHidden();

  // Mouse and keyboard as before.
  await triggers.first().click();
  await expect(sheet).toBeVisible();
  await page.mouse.click(195, 30);
  await expect(sheet).toBeHidden();
  await triggers.first().focus();
  await page.keyboard.press("Enter");
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await triggers.first().focus();
  await page.keyboard.press("Enter");
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(rename).toBeVisible();
  expect(errors).toEqual([]);
});
