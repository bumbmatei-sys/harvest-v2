import { expect, test, type Locator } from "../e2e/helpers/test";
import { origin, signIn } from "../e2e/helpers/session";
import { attached } from "../e2e/helpers/webkit";

// What only Safari's engine needs. WebKit under Playwright cannot report "installed" or give a screen safe areas, so this checks what Safari reads to
// install the app and to keep it inside the safe areas; the look on a real installed iPhone is not tested here.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, actionTimeout: 30_000 });

test("the page tells Safari how to install it and to use the whole screen", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon-180\.png/);
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect((await page.request.get(manifest.icons[0].src)).ok()).toBe(true);
});

const still = async (sheet: Locator) => {
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((node) => node.getAnimations().filter((animation) => animation.playState === "running").length)).toBe(0);
  return (await sheet.boundingBox())!;
};
// Playwright cannot drag a finger in WebKit, so the touch events the sheet listens to are made in the page. The browser's own scrolling takes no part.
const swipe = (sheet: Locator, distance: number, ms: number) => sheet.evaluate(async (node, { distance, ms }) => {
  const box = node.getBoundingClientRect(), x = box.left + box.width / 2, top = box.top + 14;
  const target = document.elementFromPoint(x, top)!;
  const send = (type: string, y: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [{ clientX: x, clientY: y, target }] });
    target.dispatchEvent(event);
  };
  send("touchstart", top);
  for (let step = 1; step <= 16; step++) { await new Promise((done) => setTimeout(done, ms / 16)); send("touchmove", top + distance * step / 16); }
  send("touchend", top + distance);
}, { distance, ms });

test("a bottom sheet springs back from a short drag, closes on a swipe, and asks before losing what was typed", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await page.goto("/account/prayer");
  await expect(page.getByRole("heading", { level: 1, name: "Prayer" })).toBeVisible();
  const sheet = page.locator("[data-prayer-form]"), question = page.getByRole("alertdialog", { name: "Discard your changes?" });
  const open = async () => { await page.getByRole("button", { name: /^(New prayer|Add a prayer)$/ }).filter({ visible: true }).tap(); return still(sheet); };

  const box = await open();
  await swipe(sheet, 80, 800);
  expect((await still(sheet)).y).toBeCloseTo(box.y, 0);
  await swipe(sheet, 420, 300);
  await expect(sheet).toHaveCount(0);

  await open();
  await sheet.getByRole("textbox", { name: "Prayer for" }).fill("Synthetic healing");
  await sheet.getByRole("textbox", { name: "Prayer for" }).blur();
  await swipe(sheet, 420, 300);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Keep editing" }).tap();
  await expect(sheet.getByRole("textbox", { name: "Prayer for" })).toHaveValue("Synthetic healing");
});

// The desktop-layout upload spec (files.spec.ts) runs in Safari on a computer; this is the same upload at phone size.
test("a file uploads from the phone screen and is listed as ready", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Upload Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/files`);
  await expect(page.getByRole("heading", { name: "Files", exact: true })).toBeVisible();
  const upload = page.getByRole("button", { name: "Upload", exact: true }).filter({ visible: true }).first();
  await attached(upload);
  await upload.tap();
  await page.getByLabel("Choose file").setInputFiles({ name: "phone-notes.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic notes\n") });
  await page.getByRole("button", { name: "Upload file", exact: true }).tap();
  await expect(page.getByRole("status").filter({ hasText: "File uploaded and ready." })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByText("phone-notes.txt").filter({ visible: true }).first()).toBeVisible();
});
