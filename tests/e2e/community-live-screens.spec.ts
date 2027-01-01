import { mkdir } from "node:fs/promises";
import { loseAnswer, saidLost } from "./helpers/lose-answer";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Livestream screens: the ministry's page and set-up (cover, video link, start, sermon notes, comments, prayer, Give, reminder), the member's watch page
// (nothing asked of the video host before play, comments, prayer drawer, prayer wall), the leader's control room (go live, approve, prayer queue,
// end with no restart) and the non-member answer. Synthetic @example.invalid people only; the video host is never contacted.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
// The dev server compiles each route on its first request.
const expect = baseExpect.configure({ timeout: 30000 });
const shots = process.env.LIVE_SHOTS ?? "audit-shots/livestream";
const sizes = [["phone", 390, 844], ["desktop", 1440, 900]] as const;
const videoHost = /youtube|youtu\.be|ytimg|googlevideo/;

/** Phone and desktop, light and dark: axe, no sideways scroll, 44px targets on the phone, and a picture. Leaves the phone size. */
async function shoot(page: Page, name: string, prepare?: () => Promise<void>, touch = "body") {
  for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await page.waitForTimeout(500);
    await expect(page.locator("[data-live-comments-loading]")).toHaveCount(0);
    await prepare?.();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${label} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label} sideways scroll`).toBe(true);
    if (label === "phone") expect(await smallTouchTargets(page, { scope: touch }), `${name} 44px`).toEqual([]);
    await page.screenshot({ path: `${shots}/${name}-${label}-${scheme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
async function person(browser: Browser, errors: string[], name: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await signIn(page, `live-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  return { context, page };
}
async function join(page: Page, slug: string) {
  await page.goto(`/communities/${slug}`);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Join Hope Church" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/communities/${slug}/forum$`));
}
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

test("Livestream: set up, watch, comment, pray, run the control room and end", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `live-host-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Pastor Grace", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  const slug = `hope-${Date.now().toString(36)}`;
  const community = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Hope Church", slug } })).json()) as { id: string };
  let current = (await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json()) as { version: number };
  current = await (await page.request.patch(`/api/workspaces/${tenant}/communities/${community.id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`/api/workspaces/${tenant}/communities/${community.id}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/docs`, { headers: { origin }, data: { title: "The light has come" } })).ok()).toBe(true);
  const member = await person(browser, errors, "Martha"), outsider = await person(browser, errors, "Oscar");
  try {
    await join(member.page, slug);

    // The ministry's page: nothing yet, then + opens the set-up of the only community.
    await page.goto(`/workspaces/${tenant}/livestream`);
    await expect(page.getByText("No livestreams yet")).toBeVisible();
    await page.locator("[data-live-new]").locator("visible=true").click();
    await expect(page).toHaveURL(new RegExp(`/livestream/new\\?community=${slug}$`));
    const drawer = page.locator("[data-live-panel]");
    const done = () => drawer.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByRole("textbox", { name: "Title", exact: true }).fill("Sunday worship");
    await page.locator("[data-live-save]").click();
    await expect(page.getByText("Use a supported video or live stream link.")).toBeVisible();
    await page.locator('[data-live-row="video"]').click();
    await drawer.getByLabel("Video link").fill("https://youtu.be/aBcDeFgHiJ1");
    await done();
    await page.locator('[data-live-row="start"]').click();
    await drawer.getByLabel("Starts").fill(localInput(new Date(Date.now() + 10 * 60_000)));
    await done();
    await page.locator('[data-live-row="notes"]').click();
    const picker = page.getByRole("dialog", { name: "Choose sermon notes" });
    await picker.getByRole("option", { name: /The light has come/ }).click();
    await picker.getByRole("button", { name: "Use as notes" }).click();
    await expect(picker).toHaveCount(0);
    await page.getByRole("switch", { name: "Give button" }).click();
    await drawer.getByLabel("Give link").fill("https://example.invalid/give");
    await done();
    await expect(page.getByRole("switch", { name: "Prayer requests" })).toBeChecked();
    await expect(page.locator('[data-live-row="reminder"]')).toContainText("15 minutes before");
    await page.locator("[data-live-save]").click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/livestream$`));
    await expect(page.locator("[data-live-coming]")).toContainText("Sunday worship");
    const [event] = (await (await page.request.get(`/api/communities/${slug}/live`)).json()) as { id: string; state: string }[];
    expect(event.state).toBe("scheduled");
    await shoot(page, "ministry-page");
    await page.goto(`/workspaces/${tenant}/livestream/${event.id}?community=${slug}`);
    await expect(page.locator('[data-live-row="video"]')).toContainText("youtu.be/aBcDeFgHiJ1");
    await shoot(page, "set-up");
    // A cover of its own: uploaded, saved with the stream and served to who may see it.
    await page.setViewportSize({ width: 390, height: 844 });
    // The picture uploaded here is the calm landscape itself, as drawn when there is none.
    const landscape = await page.locator("[data-live-cover]").first().screenshot({ style: "[data-live-cover] { border-radius: 0 !important } [data-live-cover] > div { visibility: hidden }" });
    await page.locator('input[type="file"]').setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: landscape });
    await expect(page.locator("[data-live-cover] img").first()).toBeVisible();
    await page.locator("[data-live-save]").click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/livestream$`));
    expect((await page.request.get(`/api/communities/${slug}/live/${event.id}/cover`, { maxRedirects: 0 })).status()).toBe(302);

    // The reminder is in the member's own list, once.
    const reminders = async () => ((await (await member.page.request.get("/api/account/notifications")).json()) as { events: { kind: string; subject: string }[] }).events.filter((item) => item.kind === "live_reminder");
    expect(await reminders()).toEqual([expect.objectContaining({ subject: "Sunday worship" })]);
    expect(await reminders()).toHaveLength(1);

    // A non-member never sees the stream or its cover.
    await outsider.page.goto(`/communities/${slug}/live`);
    await expect(outsider.page).toHaveURL(new RegExp(`/communities/${slug}$`));
    expect((await outsider.page.request.get(`/api/communities/${slug}/live/${event.id}`)).status()).toBe(404);
    expect((await outsider.page.request.get(`/api/communities/${slug}/live/${event.id}/cover`, { maxRedirects: 0 })).status()).toBe(404);

    // Go live from the control room.
    await page.goto(`/communities/${slug}/live/control-room?event=${event.id}`);
    await page.getByRole("button", { name: "Go live", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Go live", exact: true }).click();
    await expect(page.locator("[data-live-control]")).toHaveAttribute("data-live-control", "live");

    // Typed words are asked about before they are lost, and cancelling is not offered once live.
    await page.goto(`/workspaces/${tenant}/livestream/${event.id}?community=${slug}`);
    await page.getByRole("textbox", { name: "Title", exact: true }).fill("Half typed");
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(page.getByRole("alertdialog", { name: "Leave without saving?" })).toBeVisible();
    await page.getByRole("button", { name: "Stay", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Half typed");
    await page.goto(`/communities/${slug}/live/control-room?event=${event.id}`);
    await page.getByRole("alertdialog").getByRole("button", { name: "Leave", exact: true }).click({ timeout: 3000 }).catch(() => undefined);

    // The member watches: nothing is requested from the video host before play.
    const m = member.page, hosts: string[] = [];
    m.on("request", (request) => { if (videoHost.test(new URL(request.url()).hostname)) hosts.push(request.url()); });
    await m.goto(`/communities/${slug}/live`);
    await expect(m.locator("[data-live-stream]")).toHaveAttribute("data-live-stream", "live");
    await expect(m.locator("[data-live-give]")).toBeVisible();
    await m.locator("[data-live-notes-open]").click();
    await expect(m.locator("[data-live-notes]").getByRole("heading", { name: "The light has come" })).toBeVisible();
    await m.keyboard.press("Escape");
    const composer = m.getByRole("textbox", { name: "Add a comment" });
    await composer.fill("Greetings from Cluj!");
    // The answer is lost: pressing again leaves one comment (done-twice).
    await loseAnswer(m, /\/comments$/);
    await composer.press("Enter");
    await expect(m.getByText(saidLost)).toBeVisible();
    await composer.press("Enter");
    await expect(composer).toHaveValue("");
    await expect(m.locator('[data-live-comment="held"]')).toHaveCount(1);
    await expect(m.locator('[data-live-comment="held"]')).toContainText("Greetings from Cluj!");
    // On a phone the field sits at the bottom of the screen.
    const box = (await m.locator("[data-live-comments] [data-cp-pill]").boundingBox())!;
    expect(844 - (box.y + box.height)).toBeLessThanOrEqual(24);
    expect(844 - (box.y + box.height)).toBeGreaterThanOrEqual(11);
    const arrow = (await m.locator("[data-live-comments] [data-cp-send]").boundingBox())!;
    expect(Math.abs(arrow.y + arrow.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1.5);

    // Prayer: both switches start off; the drawer says who reads it and for how long.
    const prayer = m.locator("[data-live-prayer-sheet]"), request = "Please pray for my mother, she has surgery on Tuesday.";
    const openPrayer = async () => {
      await m.getByRole("button", { name: "Prayer", exact: true }).click();
      await prayer.getByRole("textbox", { name: "Your request" }).fill(request);
    };
    await openPrayer();
    await expect(prayer.getByRole("switch", { name: /Share on the prayer wall/ })).not.toBeChecked();
    await expect(prayer.getByRole("switch", { name: /Show my name/ })).not.toBeChecked();
    await expect(prayer.locator("[data-live-prayer-notice]")).toContainText("Deleted 30 days after it is closed, at most 90 days after you send it");
    await shoot(m, "prayer-drawer", openPrayer, "[data-live-prayer-sheet]");
    await m.reload();
    await openPrayer();
    await prayer.getByRole("switch", { name: /Share on the prayer wall/ }).click();
    const consent = prayer.getByRole("checkbox", { name: "The leaders may read this request" }), send = prayer.getByRole("button", { name: "Send prayer request" });
    await expect(consent).not.toBeChecked();
    await expect(send).toBeDisabled();
    await consent.click();
    await loseAnswer(m, /\/prayer$/);
    await send.click();
    await expect(prayer.getByText(saidLost)).toBeVisible();
    await send.click();
    await expect(prayer.getByText("Thank you. Your request was sent.")).toBeVisible();

    // The leader approves the comment and publishes the prayer.
    await page.reload();
    await expect(page.locator("[data-live-queue-item]")).toContainText("Greetings from Cluj!");
    await expect(page.locator('[data-live-figure="prayer"]')).toContainText("1");
    await shoot(page, "control-room");
    await page.getByRole("button", { name: /^Approve the comment from Martha/ }).click();
    await expect(page.locator("[data-live-queue-item]")).toHaveCount(0);
    await page.getByRole("tab", { name: /^Prayer/ }).click();
    await expect(page.locator("[data-prayer-body]")).toContainText("surgery on Tuesday");
    await expect(page.locator("[data-prayer-sender]")).toContainText("Martha");
    await page.getByRole("button", { name: "Publish to wall" }).click();
    await expect(page.getByRole("button", { name: "Remove from wall" })).toBeVisible();

    await m.reload();
    await expect(m.locator('[data-live-comment="visible"]')).toContainText("Greetings from Cluj!");
    await shoot(m, "watching");
    await m.getByRole("tab", { name: "Prayer wall" }).click();
    await expect(m.locator("[data-live-wall-item]")).toContainText("surgery on Tuesday");
    await m.reload();
    // Other words after a lost answer are another comment, never answered with the first one.
    await loseAnswer(m, /\/comments$/);
    // One comment each five seconds is the server's limit.
    await m.waitForTimeout(5_100);
    await composer.fill("Amen from the balcony.");
    await composer.press("Enter");
    await expect(m.getByText(saidLost)).toBeVisible();
    await m.waitForTimeout(5_100);
    await composer.fill("And from the front row.");
    await composer.press("Enter");
    await expect(composer).toHaveValue("");
    await expect(m.locator("[data-live-comment]").filter({ hasText: "And from the front row." })).toHaveCount(1);
    expect(hosts).toEqual([]);

    // End: no way to start it again.
    await page.reload();
    await page.getByRole("button", { name: "End livestream", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "End livestream", exact: true }).click();
    await expect(page.locator("[data-live-control]")).toHaveAttribute("data-live-control", "ended");
    await expect(page.getByRole("button", { name: "Go live", exact: true })).toHaveCount(0);
    await page.goto(`/workspaces/${tenant}/livestream`);
    await expect(page.locator("[data-live-past]")).toContainText("Sunday worship");
    expect(errors).toEqual([]);
  } finally {
    await member.context.close();
    await outsider.context.close();
  }
});

test("Livestream: with no community yet, + makes one that stays a draft and opens at Publish", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `live-new-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "New Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/livestream`);
  await page.locator("[data-live-new]").locator("visible=true").click();
  await page.getByLabel("Community name").fill("New Church family");
  await page.getByRole("button", { name: "Create community", exact: true }).click();
  // The editor is one screen, so there is no publish step to name: it opens with Publish in view.
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/communities/[0-9a-f-]+/edit`));
  await expect(page.getByRole("button", { name: "Publish", exact: true }).locator("visible=true")).toBeVisible();
  const listed = (await (await page.request.get(`/api/workspaces/${tenant}/communities`)).json()) as { status: string }[];
  expect(listed.map((item) => item.status)).toEqual(["draft"]);
});
