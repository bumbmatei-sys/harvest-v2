import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { renderEmail } from "../../src/lib/email/render";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand, type EmailDocument } from "../../src/lib/email/blocks";

// The one-screen newsletter editor's promises: typing is never lost while a save is slow, a deleted part comes back with Undo, opening a draft does not
// change what readers get, and Next schedules the text on the screen. The pictures go to CI's screen shots.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2 });

/** A draft made over the API, with every brand detail stored, so nothing needs filling in when it opens. */
async function draft(page: Page) {
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
  const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night this Saturday", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()) as { content: EmailDocument; subject: string };
  return { tenant, url: `/workspaces/${tenant}/newsletter/campaigns/${id}`, stored };
}
const sent = (doc: EmailDocument) => renderEmail(doc, { unsubscribe: "https://newsletter.example.test/unsubscribe", ministryName: "Grace Community Church", firstName: "Ana" }).html;
const part = (page: Page, type: string) => page.locator(`[data-email-canvas] li[data-block-type="${type}"]`);
const saved = (page: Page) => expect(page.locator('[data-save-status="saved"]')).toBeAttached();

test("opening a draft and tapping its parts leaves the sent email as it was", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored } = await draft(page);
  const before = sent((await stored()).content);
  await page.goto(url);
  for (const type of ["header", "hero", "text", "columns", "quote", "event", "footer"]) await part(page, type).click({ position: { x: 4, y: 4 } });
  await page.waitForTimeout(2500);
  await saved(page);
  expect(sent((await stored()).content)).toBe(before);
});

test("typing during a slow save is kept, and a deleted part comes back with Undo", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored } = await draft(page);
  let slow = true;
  await page.route("**/newsletter/campaigns/*", async (route) => {
    if (route.request().method() === "PATCH" && slow) await new Promise((done) => setTimeout(done, 3000));
    await route.continue();
  });
  await page.goto(url);
  const heading = part(page, "hero").getByRole("textbox", { name: "Heading" });
  const saving = page.waitForRequest((r) => r.method() === "PATCH" && r.url().includes("/newsletter/campaigns/"));
  await heading.fill("First words");
  await saving;
  await heading.fill("First words, then more");
  await expect(heading).toHaveValue("First words, then more");
  await expect.poll(async () => JSON.stringify((await stored()).content), { timeout: 30_000 }).toContain("First words, then more");
  slow = false;
  await saved(page);
  await expect(heading).toHaveValue("First words, then more");

  await part(page, "quote").click({ position: { x: 4, y: 4 } });
  await page.getByRole("button", { name: "Delete Quote or scripture" }).click();
  await expect(part(page, "quote")).toHaveCount(0);
  await page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" }).click();
  await expect(part(page, "quote")).toHaveCount(1);
  await expect.poll(async () => (await stored()).content.blocks.some((block) => block.type === "quote"), { timeout: 30_000 }).toBe(true);
});

test("on a phone: tall buttons, tools above the part, a merge tag that goes as one, and a long press moves a part", async ({ browser }) => {
  test.setTimeout(400_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const { url, stored } = await draft(page);
  await page.goto(url);
  await saved(page);
  for (const selector of ["[data-add-open]", "[data-next]"]) expect((await page.locator(selector).boundingBox())!.height).toBeGreaterThanOrEqual(48);

  // The tools stand above the chosen text, never on it, and close while a pop-up is open.
  await part(page, "text").click({ position: { x: 4, y: 4 } });
  const words = part(page, "text").getByRole("textbox", { name: "Email text" }), tools = page.locator("[data-canvas-toolbar]");
  await words.scrollIntoViewIfNeeded();
  const toolBox = (await tools.boundingBox())!, partBox = (await part(page, "text").boundingBox())!;
  expect(toolBox.y + toolBox.height <= partBox.y + 1 || toolBox.y >= partBox.y + partBox.height - 1).toBe(true);
  await page.locator("[data-add-open]").click();
  await expect(tools).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A merge tag reads as its name while the words are edited, is stored as it was, and one Backspace removes all of it.
  await words.click();
  await words.press("ControlOrMeta+a");
  await words.pressSequentially("Hello {{firstName}}");
  await expect(words.locator("[data-merge-pill=firstName]")).toHaveText("First name");
  await expect(words).not.toContainText("{{firstName}}", { useInnerText: true });
  const body = async () => JSON.stringify((await stored()).content.blocks.find((block) => block.type === "text"));
  await expect.poll(body, { timeout: 30_000 }).toContain("Hello {{firstName}}");
  await words.press("End");
  await words.press("Backspace");
  await expect(words.locator("[data-merge-pill]")).toHaveCount(0);
  await expect.poll(body, { timeout: 30_000 }).not.toContain("{{firstName}}");
  await expect.poll(body).toContain("Hello ");
  await saved(page);

  // A long press on a part drags it; Undo puts it back.
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const order = () => page.locator("[data-email-canvas] li[data-block]").evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.blockType));
  const before = await order(), from = part(page, "quote"), to = part(page, "event");
  await from.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const a = (await from.boundingBox())!, b = (await to.boundingBox())!;
  const finger = await context.newCDPSession(page), x = a.x + 6, start = a.y + 8, end = b.y + b.height - 8;
  await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: start }] });
  await page.waitForTimeout(400);
  for (let step = 1; step <= 10; step++) { await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: start + (end - start) * step / 10 }] }); await page.waitForTimeout(50); }
  await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(order).not.toEqual(before);
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Undo" }).click();
  await expect.poll(order).toEqual(before);
  await context.close();
});

test("pictures: the editor, a chosen text, Add, Next and a new empty newsletter", async ({ page }) => {
  test.setTimeout(400_000);
  const { tenant, url } = await draft(page);
  const shots = async (name: string, width: number, height: number) => {
    await page.setViewportSize({ width, height });
    const paint = (theme: string) => page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, theme);
    for (const theme of ["light", "dark"]) {
      await paint(theme);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `audit-shots/${name}-${width}-${theme}.png` });
    }
    await paint("light");
  };
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(url);
    await expect(page.locator("[data-email-canvas]")).toBeVisible();
    await saved(page);
    await shots("newsletter-editor", width, height);
    await part(page, "text").click({ position: { x: 4, y: 4 } });
    await page.locator("[data-email-canvas]").getByRole("textbox", { name: "Email text" }).selectText();
    await shots("newsletter-text-toolbar", width, height);
    if (width < 1024) {
      await page.locator("[data-add-open]").click();
      await shots("newsletter-add", width, height);
      await page.keyboard.press("Escape");
    }
    await page.locator("[data-next]").click();
    await expect(page.locator("[data-send-panel=send]")).toBeVisible();
    await shots("newsletter-next", width, height);
    await page.keyboard.press("Escape");
  }
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "New campaign" }).click();
  const blank = page.locator('[role="dialog"] [data-template="blank"]').getByRole("button", { name: "Use Blank" });
  if (await blank.count()) await blank.click();
  await expect(page.locator("[data-email-canvas]")).toBeVisible();
  for (const [width, height] of [[390, 844], [1440, 900]] as const) await shots("newsletter-new", width, height);
});
