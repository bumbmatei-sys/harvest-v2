import { randomUUID } from "node:crypto";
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
  for (const type of ["header", "hero", "text", "signoff", "title", "events", "verse", "articles", "giving", "social", "footer"]) await part(page, type).first().click({ position: { x: 4, y: 4 } });
  await page.waitForTimeout(2500);
  await saved(page);
  expect(sent((await stored()).content)).toBe(before);
});

test("words typed while the writing box is slow to load stay in the new part, and the subject keeps its own", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored } = await draft(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  const words = async () => (await stored()).content.blocks.filter((block) => block.type === "text").map((block) => JSON.stringify(block));
  // The writing box is fetched the first time it is needed: hold that back.
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.locator("[data-add-open]").click();
  await expect(page.locator("[data-add=text]")).toBeVisible();
  await page.route(/\/_next\/static\//, async (route) => { await held; await route.continue(); });
  await page.locator("[data-add=text]").click();
  await page.keyboard.type("Bring a friend");
  await page.locator('[data-editor-row="mail"]').click();
  const subject = page.locator("#nl-subject");
  await subject.click();
  await subject.press("End");
  await page.keyboard.type(" at seven");
  release();
  await expect.poll(async () => (await words()).join(), { timeout: 30_000 }).toContain("Bring a friend");
  await expect(page.locator("[data-cursor-holder]")).toHaveCount(0);
  await expect(subject).toHaveValue("Youth night this Saturday at seven");
  await expect(subject).toBeFocused();
  expect((await words()).join()).not.toContain("at seven");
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
  // A tap before the page is ready chooses nothing.
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const heading = part(page, "hero").getByRole("textbox", { name: "Heading" });
  await part(page, "hero").click({ position: { x: 2, y: 2 } });
  const saving = page.waitForRequest((r) => r.method() === "PATCH" && r.url().includes("/newsletter/campaigns/"));
  await heading.fill("First words");
  await saving;
  await heading.fill("First words, then more");
  await expect(heading).toHaveText("First words, then more");
  await expect.poll(async () => JSON.stringify((await stored()).content), { timeout: 30_000 }).toContain("First words, then more");
  slow = false;
  await saved(page);
  await expect(heading).toHaveText("First words, then more");

  await part(page, "verse").click({ position: { x: 4, y: 4 } });
  await page.getByRole("button", { name: "Delete Bible verse" }).click();
  await expect(part(page, "verse")).toHaveCount(0);
  await page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" }).click();
  await expect(part(page, "verse")).toHaveCount(1);
  await expect.poll(async () => (await stored()).content.blocks.some((block) => block.type === "verse"), { timeout: 30_000 }).toBe(true);
});

test("on a phone: tall buttons, tools above the part, a merge tag that goes as one, and a long press moves a part", async ({ browser }) => {
  test.setTimeout(400_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const { url, stored } = await draft(page);
  await page.goto(url);
  await saved(page);
  for (const selector of ["[data-add-open]", "[data-next]"]) expect((await page.locator(selector).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // The email's own headings are drawn on a phone: the app hides page titles, not these.
  expect((await part(page, "hero").locator("h1").boundingBox())!.height).toBeGreaterThan(20);

  // The tools stand above the chosen text, never on it, and close while a pop-up is open.
  await part(page, "text").click({ position: { x: 4, y: 4 } });
  const words = part(page, "text").getByRole("textbox", { name: "Email text" }), tools = page.locator("[data-canvas-toolbar]");
  await words.scrollIntoViewIfNeeded();
  // Docked at the bottom of a phone, above Add and Next, off the letter's own button.
  const toolBox = (await tools.boundingBox())!, addBox = (await page.locator("[data-add-open]").boundingBox())!;
  expect(toolBox.y + toolBox.height).toBeLessThanOrEqual(addBox.y);
  expect(toolBox.y).toBeGreaterThan(844 / 2);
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

  // Add, Text: the cursor is taken inside the tap (an iPhone opens its keyboard only then), and words typed at once land in the new part.
  await page.locator("[data-add-open]").click();
  await page.locator("[data-add=text]").click();
  expect(await page.evaluate(() => { const at = document.activeElement as HTMLElement; return at.tagName === "TEXTAREA" || at.isContentEditable; })).toBe(true);
  await page.keyboard.type("Bring");
  await expect.poll(async () => JSON.stringify((await stored()).content), { timeout: 30_000 }).toContain("Bring");
  await expect(page.locator("[data-cursor-holder]")).toHaveCount(0);
  await page.keyboard.type(" a friend");
  await expect.poll(async () => JSON.stringify((await stored()).content), { timeout: 30_000 }).toContain("Bring a friend");
  await saved(page);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // A long press on a part drags it; Undo puts it back.
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const order = () => page.locator("[data-email-canvas] li[data-block]").evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.blockType));
  const before = await order(), from = part(page, "events"), to = part(page, "verse");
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

test("the subject is kept as typed, an existing event keeps its own time, and the heading is drawn as it is sent", async ({ browser }) => {
  test.setTimeout(400_000);
  // The writer is in Los Angeles; the ministry and its event are in Bucharest.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
  const page = await context.newPage();
  const { tenant, url } = await draft(page);
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const starts = new Date(Date.now() + 14 * 86_400_000);
  starts.setUTCHours(16, 0, 0, 0);
  const event = await page.request.put(`/api/workspaces/${tenant}/events/${randomUUID()}`, { headers: { origin }, data: { version: 0, title: "Harvest supper", description: "", location: null, joinUrl: null,
    timeZone: "Europe/Bucharest", startsAt: starts.toISOString(), endsAt: new Date(starts.getTime() + 3_600_000).toISOString(), capacity: null, reminderMinutes: null } });
  expect(event.status(), await event.text()).toBeLessThan(300);

  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await page.getByRole("button", { name: "New newsletter" }).click();
  const blank = page.locator('[role="dialog"] [data-template="blank"]').getByRole("button", { name: /^Use / });
  if (await blank.count()) await blank.click();
  await expect(page.locator("[data-email-canvas]")).toBeVisible();
  // Under the greeting a grey hint shows where to write; it is on the screen only.
  await expect(page.locator("[data-news-hint]")).toHaveText("Write your news");
  // Nothing is said about saving on a new, untouched newsletter.
  await page.waitForTimeout(2500);
  await expect(page.locator("[data-save-status]")).toHaveText("");
  await expect(page.getByRole("navigation", { name: /breadcrumb/i })).toContainText("Newsletters");
  const id = page.url().split("/campaigns/")[1].split(/[/?]/)[0];
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()) as { subject: string; name: string; content: EmailDocument };

  await page.locator('[data-editor-row="mail"]').click();
  const subject = page.locator("#nl-subject");
  await expect(subject).toHaveValue("");
  for (const words of ["Draft agenda for Sunday", " Drafting our year"]) {
    await subject.fill("");
    await subject.pressSequentially(words);
    await expect(subject).toHaveValue(words);
    await expect.poll(async () => (await stored()).subject, { timeout: 30_000 }).toBe(words.trim());
    await expect.poll(async () => (await stored()).name).toBe(words.trim());
  }
  await page.keyboard.press("Escape");

  // A new text part takes the cursor.
  await page.getByRole("button", { name: /^Text$/ }).click();
  await expect(page.locator('[data-email-canvas] li[data-chosen] [contenteditable=true]')).toBeFocused();

  await page.getByRole("button", { name: /^Events$/ }).click();
  await page.locator("[data-event-choice]").filter({ hasText: "Harvest supper" }).click();
  const expected = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Europe/Bucharest" }).format(starts);
  await expect.poll(async () => (await stored()).content.blocks.flatMap((block) => block.type === "events" ? block.items.map((item) => item.detail) : []), { timeout: 30_000 }).toContain(expected);
  // Added above the sign-off.
  const blocks = (await stored()).content.blocks;
  expect(blocks[blocks.length - 1].type).toBe("footer");

  // The heading without a picture: the editor's panel has the sent email's colour.
  await page.goto(url);
  const colour = await page.locator("[data-email-canvas] .em-hero").first().evaluate((node) => getComputedStyle(node).backgroundColor);
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: /^See it as/ }).click();
  const sentHero = page.frameLocator('[data-editor-drawer=reader] iframe').locator(".em-hero").first();
  expect(await sentHero.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(colour);
  await context.close();
});

test("an events list that cannot be read says so, with Try again", async ({ page }) => {
  test.setTimeout(300_000);
  const { url } = await draft(page);
  let fail = true;
  await page.route("**/events?*", (route) => fail ? route.fulfill({ status: 500, contentType: "application/json", body: "{\"error\":\"no\"}" }) : route.continue());
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.getByRole("button", { name: /^Events$/ }).click();
  await expect(page.locator("[data-load-failed]")).toBeVisible();
  fail = false;
  await page.locator("[data-load-failed]").getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-load-failed]")).toHaveCount(0);
});

test("on a phone, Back closes the drawer on top and never leaves the editor", async ({ browser }) => {
  test.setTimeout(400_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const { url } = await draft(page);
  await page.goto(url);
  // Opening saves nothing now, so wait for the screen to take taps.
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const drawers = page.locator("[data-editor-drawer], [data-sender-drawer]"), top = (name: string) => page.locator(name === "sender" ? "[data-sender-drawer]" : `[data-editor-drawer=${name}]`);
  const still = async () => { await expect(page).toHaveURL(new RegExp(url.replace(/[/]/g, "\\/"))); await expect(page.locator("[data-email-canvas]")).toBeVisible(); };
  /** Back closes what is named; `under` is the drawer it was opened from, if any. */
  const back = async (name: string, under?: string) => {
    await expect(top(name)).toBeVisible();
    await page.goBack();
    if (under) await expect(top(under)).toBeVisible(); else await expect(drawers).toHaveCount(0);
    await still();
  };
  const more = async (item: RegExp) => { await page.getByRole("button", { name: "More options" }).click(); await page.getByRole("menuitem", { name: item }).click(); };

  await page.locator('[data-editor-row="audience"]').click(); await back("audience");
  await page.locator('[data-editor-row="mail"]').click(); await back("mail");
  await page.locator('[data-editor-row="mail"]').click();
  await page.locator("[data-sender-setup]").click(); await back("sender", "mail"); await back("mail");
  await page.locator("[data-add-open]").click(); await back("add");
  for (const view of ["events", "articles"]) {
    await page.locator("[data-add-open]").click();
    await page.locator(`[data-add=${view}]`).click();
    await page.goBack();
    await expect(page.locator("[data-add-tiles]")).toBeVisible();
    await back("add");
  }
  await page.locator("[data-add-open]").click();
  await page.locator('[data-editor-drawer="add"] [data-editor-row="design"]').click(); await back("design");
  await more(/^Rename/); await back("rename");
  await more(/^See it as/);
  await expect(page.locator("[data-email-preview] [aria-pressed=true]")).toHaveText("Mobile");
  await back("reader");
  await more(/^Templates/); await back("templates");
  await page.locator("[data-add-cover]").click(); await back("cover");
  await part(page, "verse").click({ position: { x: 4, y: 4 } });
  await page.getByRole("button", { name: "Edit Bible verse" }).click(); await back("part");
  await page.locator("[data-next]").click(); await back("send");
  for (const [row, name] of [["send-when", "when"], ["send-audience", "audience"], ["send-reader", "reader"]] as const) {
    await page.locator("[data-next]").click();
    await page.locator(`[data-editor-row="${row}"]`).click();
    await back(name, "send"); await back("send");
  }
  await context.close();
});

test("opening a draft writes nothing, so a colleague can go on writing it", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant } = await draft(page);
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  // Written before the ministry had a mailing address: the editor shows the one it has now.
  const added = await page.request.put(`/api/workspaces/${tenant}/newsletter/mailing-address`, { headers: { origin }, data: { address: "100 Main Street, Springfield" } });
  expect(added.status(), await added.text()).toBeLessThan(300);
  const made = await page.request.post(api, { headers: { origin }, data: { name: "Old letter", subject: "Old letter", preheader: null, selection: { listIds: [], segmentIds: [] }, content: templateDocument("weekly-update", { ...defaultBrand, address: "" }) } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const version = async () => ((await (await page.request.get(`${api}/${id}`)).json()) as { version: number }).version;
  const before = await version();
  let writes = 0;
  page.on("request", (request) => { if (request.method() === "PATCH" && request.url().endsWith(id)) writes++; });
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-email-canvas]")).toBeVisible();
  await page.waitForTimeout(4000);
  expect(writes).toBe(0);
  expect(await version()).toBe(before);
});

test("a renamed blank newsletter still has no subject", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant } = await draft(page);
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await page.getByRole("button", { name: "New newsletter" }).click();
  const blank = page.locator('[role="dialog"] [data-template="blank"]').getByRole("button", { name: "Use Blank" });
  if (await blank.count()) await blank.click();
  await expect(page.locator("[data-email-canvas]")).toBeVisible();
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.locator("#nl-name").fill("Autumn letter");
  await saved(page);
  await page.reload();
  await expect(page.locator('[data-editor-row="mail"]')).toContainText("Add a subject");
  await page.locator('[data-editor-row="mail"]').click();
  await expect(page.locator("#nl-subject")).toHaveValue("");
});

test("a new part is sent with only what was written in it", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored } = await draft(page);
  await page.goto(url);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const add = async (name: string) => page.getByRole("button", { name: new RegExp(`^${name}$`) }).click();
  await add("Text");
  const box = page.locator("[data-email-canvas] li[data-chosen] [contenteditable=true]");
  await expect(box).toBeFocused();
  await expect(page.locator("[data-email-canvas] [data-text-hint]")).toHaveText("Write something here.");
  await box.pressSequentially("Bring a friend");
  await add("Text");
  await add("Button");
  await expect.poll(async () => JSON.stringify((await stored()).content), { timeout: 30_000 }).toContain("Bring a friend");
  await saved(page);
  const content = (await stored()).content, html = sent(content);
  expect(html).toContain("Bring a friend</p>");
  expect(JSON.stringify(content)).not.toContain("Write something here");
  expect(html).not.toContain("Write something here");
  expect(html).not.toContain("Button label");
  expect(html).not.toContain("<p class=\"em-ink\" style=\"margin:0 0 16px;font-family:\"></p>");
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
  await page.getByRole("button", { name: "New newsletter" }).click();
  const blank = page.locator('[role="dialog"] [data-template="blank"]').getByRole("button", { name: "Use Blank" });
  if (await blank.count()) await blank.click();
  await expect(page.locator("[data-email-canvas]")).toBeVisible();
  for (const [width, height] of [[390, 844], [1440, 900]] as const) await shots("newsletter-new", width, height);
});

const tags = "{{firstName}} {{ministryName}}";
/** Every kind of part that has words typed on the canvas, each word field carrying both merge tags. */
const tagged = [
  { id: "t-head", type: "header", title: `Head ${tags}`, showLogo: true, align: "left" },
  { id: "t-hero", type: "hero", imageUrl: "", alt: "", art: "wheat", kicker: `K ${tags}`, heading: `H ${tags}`, text: `T ${tags}`, buttonLabel: `B ${tags}`, buttonUrl: "https://example.org/a" },
  { id: "t-sign", type: "signoff", name: `N ${tags}`, role: `R ${tags}`, imageUrl: "", alt: "" },
  { id: "t-title", type: "title", text: `Ti ${tags}` },
  { id: "t-rows", type: "events", items: [{ front: "date", day: "Sun 27", title: `Supper ${tags}`, detail: `D ${tags}`, url: "https://example.org/b" }] },
  { id: "t-list", type: "prayer", items: [{ front: "none", title: `P ${tags}` }] },
  { id: "t-verse", type: "verse", text: `V ${tags}`, reference: `Ref ${tags}`, imageUrl: "", alt: "", art: "verse" },
  { id: "t-quote", type: "quote", text: `Q ${tags}`, cite: `C ${tags}`, role: `Ro ${tags}` },
  { id: "t-give", type: "giving", heading: `G ${tags}`, text: `Gt ${tags}`, buttonLabel: `Gb ${tags}`, buttonUrl: "https://example.org/c" },
  { id: "t-button", type: "button", label: `Bl ${tags}`, url: "https://example.org/d" },
  { id: "t-video", type: "video", thumbnailUrl: "", alt: "", videoUrl: "https://example.org/e", caption: `Cap ${tags}` },
  { id: "t-event", type: "event", title: `E ${tags}`, date: "Sun 27", time: "10", location: "Hall", buttonLabel: `Eb ${tags}`, buttonUrl: "https://example.org/f" },
  { id: "t-side", type: "imageText", imageUrl: "", alt: "", heading: `Ih ${tags}`, text: `It ${tags}`, side: "left" },
  { id: "t-two", type: "sideBySide", title: `Sb ${tags}`, text: `Sbt ${tags}`, buttonLabel: "Read", buttonUrl: "https://example.org/g", imageUrl: "", alt: "", art: "wheat" },
  { id: "t-numbers", type: "numbers", heading: `Nu ${tags}`, items: [{ number: "12", meaning: `M ${tags}` }] },
  { id: "t-steps", type: "steps", heading: `St ${tags}`, items: [{ title: `S ${tags}`, detail: `Sd ${tags}`, state: "now" }] },
  { id: "t-notice", type: "notice", icon: "clock", title: `No ${tags}`, text: `Not ${tags}` },
  { id: "t-team", type: "team", heading: `Te ${tags}`, items: [{ name: `Tn ${tags}`, role: `Tr ${tags}` }] },
  { id: "t-course", type: "course", kicker: `Ck ${tags}`, title: `Cs ${tags}`, line: `Cl ${tags}`, buttonLabel: `Cb ${tags}`, url: "https://example.org/h", imageUrl: "", alt: "", art: "hills" },
  { id: "t-ebook", type: "ebook", kicker: `Ek ${tags}`, title: `Et ${tags}`, line: `El ${tags}`, buttonLabel: "Read it", url: "https://example.org/i", imageUrl: "", alt: "", art: "growth" },
  { id: "t-come", type: "coming", month: "", day: "9", weekday: "SAT", title: `Co ${tags}`, line: `Coline ${tags}`, buttonLabel: `Cob ${tags}`, declineLabel: `Cod ${tags}`, url: "https://example.org/events/k", imageUrl: "", alt: "", art: "wheat" },
  { id: "t-date", type: "saveDate", month: "May", day: "1", weekday: "Friday", title: `Sd ${tags}`, line: `Sdl ${tags}`, buttonLabel: "See", url: "https://example.org/l" },
  { id: "t-place", type: "place", title: `Pl ${tags}`, line: `Pll ${tags}`, buttonLabel: "Directions", url: "https://example.org/m" },
  { id: "t-serve", type: "serve", heading: `Sv ${tags}`, items: [{ title: `Svt ${tags}`, detail: `Svd ${tags}` }], buttonLabel: `Svb ${tags}`, url: "https://example.org/n" },
  { id: "t-ask", type: "question", heading: `Qu ${tags}`, items: ["Tuesday"], buttonLabel: `Qub ${tags}`, url: "https://example.org/o" },
  { id: "t-read", type: "readings", heading: `Rd ${tags}`, items: [{ day: "M", passage: `Rp ${tags}` }], buttonLabel: "Open", url: "https://example.org/j" },
  { id: "t-foot", type: "footer", note: `F ${tags}` },
] as const;

/** A draft holding exactly these parts. */
async function withBlocks(page: Page, blocks: readonly object[]) {
  const made = await draft(page);
  const api = made.url.replace("/workspaces/", "/api/workspaces/");
  const now = (await (await page.request.get(api)).json()) as { name: string; subject: string; version: number; content: EmailDocument };
  const patched = await page.request.patch(api, { headers: { origin }, data: { name: now.name, subject: now.subject, preheader: null, selection: { listIds: [], segmentIds: [] }, content: { ...now.content, blocks }, version: now.version } });
  expect(patched.status(), await patched.text()).toBeLessThan(300);
  await page.goto(made.url);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  return made;
}

test("typing on the canvas never turns a merge tag into a name, on any part, even when the first tap takes the focus", async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { stored } = await withBlocks(page, tagged);
  for (const block of tagged) {
    const li = page.locator(`[data-email-canvas] li[data-block="${block.id}"]`);
    // The first tap goes to what takes the focus: a button or a linked title, when the part has one.
    const link = li.locator("a[data-edit], a:has([data-edit]), [data-edit] a, p[data-edit] a").first();
    if (await link.count()) await link.click(); else await li.locator("[data-edit]").first().click();
    const fields = await li.locator("[data-edit]").evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.edit!));
    expect(fields.length, block.id).toBeGreaterThan(0);
    for (const field of fields) {
      await li.locator(`[data-edit="${field}"]`).first().click();
      await page.keyboard.press("End");
      await page.keyboard.type("z");
    }
    // Every field of this part took what was typed, wherever in it the cursor stood.
    await expect.poll(async () => {
      const now = (await stored()).content.blocks.find((one) => one.id === block.id) as unknown as Record<string, unknown>;
      return fields.filter((field) => { const [name, index, key] = field.split("."); const value = index === undefined ? now[name!] : (now.items as Record<string, string>[])[Number(index)]![key!]; return !String(value).includes("z"); });
    }, { timeout: 30_000, message: block.id }).toEqual([]);
  }
  await saved(page);
  const after = (await stored()).content;
  const text = JSON.stringify(after);
  expect(text).not.toContain("Ana");
  expect(text).not.toContain("Grace Community Church");
  expect(text).not.toContain("[First name]");
  for (const tag of ["{{firstName}}", "{{ministryName}}"]) expect(text.split(tag).length).toBe(JSON.stringify(tagged).split(tag).length);
  expect(errors).toEqual([]);
});

test("Undo, by button and by keys, leaves the canvas with the words that are sent", async ({ page }) => {
  test.setTimeout(300_000);
  const { stored } = await withBlocks(page, [{ id: "u-title", type: "title", text: "Coming up" }]);
  const words = page.locator('[data-block="u-title"] [data-edit="text"]');
  const text = async () => ((await stored()).content.blocks[0] as { text: string }).text;
  const same = async () => { await expect.poll(async () => (await words.innerText()) === (await text()), { timeout: 30_000 }).toBe(true); await saved(page); };
  // The first tap chooses the part, the next puts the cursor in its words.
  await words.click(); await words.click(); await page.keyboard.press("End"); await page.keyboard.type(" soon");
  await expect.poll(text, { timeout: 30_000 }).toBe("Coming up soon");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(text, { timeout: 30_000 }).toBe("Coming up");
  await same();
  await words.click(); await page.keyboard.press("End"); await page.keyboard.type(" now");
  await expect.poll(text, { timeout: 30_000 }).toBe("Coming up now");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(text, { timeout: 30_000 }).not.toBe("Coming up now");
  await same();
});

test("a text is held to its limit while typing and pasting, so saving never stops", async ({ page, context }) => {
  test.setTimeout(300_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { stored } = await withBlocks(page, [{ id: "l-title", type: "title", text: "A" }, { id: "l-button", type: "button", label: "Go", url: "https://example.org" }]);
  const title = page.locator('[data-block="l-title"] [data-edit="text"]');
  await title.click(); await title.click(); await page.keyboard.press("End");
  await page.evaluate(() => navigator.clipboard.writeText("x".repeat(300)));
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(async () => ((await stored()).content.blocks[0] as { text: string }).text.length, { timeout: 30_000 }).toBe(100);
  await saved(page);
  await expect(title).toHaveText("A" + "x".repeat(99));
  const label = page.locator('[data-block="l-button"] [data-edit="label"]');
  await label.click(); await label.click(); await page.keyboard.press("End"); await page.keyboard.type("y".repeat(70));
  await expect.poll(async () => ((await stored()).content.blocks[1] as { label: string }).label.length, { timeout: 30_000 }).toBe(60);
  await saved(page);
});

test("a blank at the start or end of a button's words leaves the cursor where it is, and a full text refuses the new letter", async ({ page }) => {
  test.setTimeout(300_000);
  const full = "a".repeat(58) + "bc";
  const { stored } = await withBlocks(page, [{ id: "b-blank", type: "button", label: "Go", url: "https://example.org" }, { id: "b-full", type: "button", label: full, url: "https://example.org" }, { id: "b-stored", type: "hero", imageUrl: "", alt: "", art: "wheat", kicker: "", heading: "Stay", text: "", buttonLabel: "Come ", buttonUrl: "https://example.org" }]);
  const words = async (at: number) => ((await stored()).content.blocks[at] as { label: string }).label;
  // Words stored with a blank are drawn without it. Typing in another text of the same part must not count that as a change and redraw.
  const kept = page.locator('[data-block="b-stored"] [data-edit="heading"]');
  await kept.click(); await kept.click();
  await page.keyboard.press("Home"); await page.keyboard.type("abc", { delay: 400 });
  await expect.poll(async () => ((await stored()).content.blocks[2] as { heading: string }).heading, { timeout: 30_000 }).toBe("abcStay");
  const label = page.locator('[data-block="b-blank"] [data-edit="label"]');
  await label.click(); await label.click();
  await page.keyboard.press("End"); await page.keyboard.type(" on", { delay: 400 });
  await expect.poll(() => words(0), { timeout: 30_000 }).toBe("Go on");
  await page.keyboard.press("Home"); await page.keyboard.type(" we ", { delay: 400 });
  await expect.poll(() => words(0), { timeout: 30_000 }).toBe(" we Go on");
  const second = page.locator('[data-block="b-full"] [data-edit="label"]');
  await second.click(); await second.click();
  await page.keyboard.press("Home"); await page.keyboard.press("ArrowRight"); await page.keyboard.type("zz", { delay: 400 });
  await expect(second).toHaveText(full);
  // The cursor stayed after the first letter: what is taken out there is that letter.
  await page.keyboard.press("Backspace");
  await expect.poll(() => words(1), { timeout: 30_000 }).toBe(full.slice(1));
  await saved(page);
});

test("Add offers only what an outsider can open of the ministry's courses, communities and reading plans, and copies it into the email", async ({ page }) => {
  test.setTimeout(300_000);
  const item = (title: string, publicationVisibility: string) => ({ id: randomUUID(), slug: title.toLowerCase().replace(/ /g, "-"), title, summary: `About ${title}`, coverFileId: null, publicationVisibility });
  await page.route("**/api/workspaces/*/catalog?kind=course", (route) => route.fulfill({ json: { items: [item("Open course", "public"), item("Members course", "community"), item("Draft course", "draft")] } }));
  await page.route("**/api/workspaces/*/reading-plans", (route) => route.fulfill({ json: { plans: [{ id: randomUUID(), published: { title: "A week of psalms", days: [{ passages: [{ book: "PSA", chapter: 23 }] }] } }, { id: randomUUID(), published: null }] } }));
  await page.route("**/api/workspaces/*/link-in-bio?peek=1", (route) => route.fulfill({ json: { handle: "grace" } }));
  await page.route("**/api/workspaces/*/link-in-bio", (route) => route.fulfill({ json: { handle: "grace", status: "published", publicOrigin: "https://example.org" } }));
  await page.route("**/api/workspaces/*/link-in-bio/choices", (route) => route.fulfill({ json: { events: [{ slug: "baptism-sunday", title: "Baptism Sunday", startsAt: "2027-02-14T15:00:00.000Z", timeZone: "America/Chicago", location: "By the harbour" }] } }));
  await page.route("**/api/workspaces/*/profile", (route) => route.fulfill({ json: { locations: [{ id: randomUUID(), name: "Harbour Light Church", address1: "12 Quay Street", address2: null, city: "Harbour Town", region: null, postalCode: null, visibility: "public" }, { id: randomUUID(), name: "Staff house", address1: "1 Private Lane", address2: null, city: "Harbour Town", region: null, postalCode: null, visibility: "staff" }] } }));
  const { stored } = await withBlocks(page, [{ id: "p-title", type: "title", text: "News" }]);
  const add = async (kind: string) => { await page.locator(`[data-add="${kind}"]`).click(); return page.locator(`[data-add-picks="${kind}"] [data-pick]`); };
  const courses = await add("course");
  await expect(courses).toHaveText(["Open course"]);
  await courses.first().click();
  await expect.poll(async () => (await stored()).content.blocks.at(-1), { timeout: 30_000 }).toMatchObject({ type: "course", title: "Open course", line: "About Open course", kicker: "Course", buttonLabel: "Start the course" });
  await expect(page.locator('[data-email-canvas] li[data-block-type="course"]')).toContainText("Start the course");
  await page.goto(page.url());
  const plans = await add("readings");
  await expect(plans).toHaveText(["A week of psalms"]);
  await plans.first().click();
  await expect.poll(async () => (await stored()).content.blocks.at(-1), { timeout: 30_000 }).toMatchObject({ type: "readings", items: [{ day: "1", passage: "Psalms 23" }] });
  await saved(page);
  await page.goto(page.url());
  const dates = await add("saveDate");
  await expect(dates).toHaveText(["Baptism Sunday"]);
  await dates.first().click();
  await expect.poll(async () => (await stored()).content.blocks.at(-1), { timeout: 30_000 }).toMatchObject({ type: "saveDate", month: "February", day: "14", weekday: "Sunday", line: "9:00 AM, By the harbour", url: "https://example.org/@grace/events/baptism-sunday" });
  await saved(page);
  await page.goto(page.url());
  // Only a place the ministry shows publicly is offered.
  const places = await add("place");
  await expect(places).toHaveText(["Harbour Light Church"]);
  await places.first().click();
  await expect.poll(async () => (await stored()).content.blocks.at(-1), { timeout: 30_000 }).toMatchObject({ type: "place", title: "Harbour Light Church", line: "12 Quay Street, Harbour Town" });
  await saved(page);
});
