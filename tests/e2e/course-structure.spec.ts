import { mkdir, readFile } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Courses follow-up slice 1 (0130): the owner builds Level -> Section -> Lesson with the course's own names and a lesson video link; the learner sees
// the structure and a click-to-load video that requests nothing from the video host before play.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const shots = process.env.COURSE_STRUCTURE_SHOTS ?? "docs/screenshots/course-structure";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("input,textarea,select,button[role=radio]"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });
const videoHosts = /youtube-nocookie\.com|youtube\.com|ytimg\.com|vkvideo\.ru|vk\.com|userapi\.com/;
/** True when the e2e server noted a dev chunk failure ("<epoch ms> <message>" lines) at or after `since`, that is, during this test. */
const devFailureSince = (log: string, since: number) => log.split("\n").some((line) => Number(line.split(" ", 1)[0]) >= since);
async function check(page: Page, name: string, width: number, scheme: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scrolls sideways`).toBe(true);
}

test("owner names and builds levels and sections with a video lesson; the learner sees the structure and a click-to-load video", async ({ page, browser }) => {
  test.setTimeout(900_000);
  const started = Date.now();
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const slug = `discipleship-${Date.now().toString(36)}`;
  const created = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug, title: "Discipleship path", visibility: "unlisted",
    lessons: [{ title: "Welcome", body: body("You are here."), published: true }] } });
  expect(created.status()).toBe(200);
  const { id } = await created.json() as { id: string };
  const editor = `/workspaces/${tenant}/products/${id}`;

  // A course without levels is the plain lesson list, as before.
  await page.goto(editor);
  await hydrated(page);
  const rows = page.locator("[data-builder-block]"), lesson = page.locator("[data-lesson-screen]"), drawer = page.locator('[data-builder-panel="structure"]');
  const names = async () => { await page.getByRole("button", { name: "More actions" }).click(); await page.getByRole("menuitem", { name: "Sections and names" }).click(); await expect(drawer).toBeVisible(); };
  const action = async (name: string) => { await page.getByRole("button", { name: "Lesson actions" }).click(); await page.getByRole("menuitem", { name }).click(); };
  const read = async () => JSON.stringify(await (await page.request.get(`/api/workspaces/${tenant}/catalog/${id}`)).json());
  await expect(rows).toHaveCount(1);
  await names();
  await expect(page.locator("[data-section], [data-level]")).toHaveCount(0);

  // Rename the parts, then add a section and a level: the first level takes every section.
  await drawer.getByLabel("Level name").fill("Module");
  await drawer.getByLabel("Section name").fill("Week");
  await drawer.getByRole("button", { name: "Add Week" }).click();
  await expect(drawer.locator("[data-section]")).toHaveCount(2);
  await drawer.getByRole("button", { name: "Add Module" }).click();
  await expect(drawer.locator("[data-level]")).toHaveCount(1);
  await drawer.getByLabel("Title of Module 1").fill("Foundations");
  await drawer.getByLabel("Title of Week 1").fill("Getting started");
  await drawer.getByLabel("Title of Week 2").fill("Prayer");
  await page.keyboard.press("Escape");

  // A new lesson joins the last section and opens at once.
  await page.locator("[data-builder-add]").click();
  await page.getByRole("menuitem", { name: /video/i }).click();
  await lesson.getByLabel("Lesson title").fill("Praying daily");
  await lesson.getByRole("switch", { name: "Visible to learners" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("Prayer");

  // Up and down carry a lesson across the section edge and back.
  await rows.first().locator("[data-builder-open]").click();
  await action("Move down");
  await expect(rows.first()).toContainText("Prayer");
  await action("Move up");
  await expect(rows.first()).toContainText("Getting started");

  // A link that is not an accepted video link is not saved; a real one is kept as provider and id.
  await rows.nth(1).locator("[data-builder-open]").click();
  const video = lesson.getByLabel("Video link");
  await lesson.getByRole("button", { name: "Paste a link" }).click();
  await video.fill("javascript:alert(1)");
  await expect(lesson.getByText("Use a supported video link.")).toBeVisible();
  // A bad link holds the save back: nothing is stored while it is there.
  await lesson.getByLabel("Lesson title").fill("Praying every day");
  await page.waitForTimeout(3_000);
  expect(await read()).not.toContain("Praying every day");
  await expect(page.getByRole("status").filter({ hasText: "Not saved yet" }).first()).toBeVisible();
  await lesson.getByLabel("Lesson title").fill("Praying daily");
  await video.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s");
  await expect.poll(read, { timeout: 90_000 }).toContain('"id":"dQw4w9WgXcQ"');

  await page.reload();
  await hydrated(page);
  await names();
  await expect(drawer.getByLabel("Level name")).toHaveValue("Module");
  await expect(drawer.getByLabel("Title of Module 1")).toHaveValue("Foundations");
  await expect(drawer.getByLabel("Title of Week 2")).toHaveValue("Prayer");
  await page.keyboard.press("Escape");
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1280, 900], [360, 800]] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    // The levels and sections are in the builder's "Sections and names" drawer.
    await page.reload();
    await hydrated(page);
    if (width < 1024) await page.locator('[data-builder-section="structure"]').click(); else await names();
    await expect(page.locator("[data-level]")).toBeVisible();
    await check(page, "editor-structure", width, scheme);
    await page.screenshot({ path: `${shots}/editor-structure-${width}-${scheme}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await hydrated(page);
  await page.locator("[data-builder-publish]").click();
  // The first publish compiles the state route on the dev server.
  const [published] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === `/api/workspaces/${tenant}/catalog/${id}/state` && response.request().method() === "PUT", { timeout: 90_000 }),
    page.locator("[data-builder-confirm]").click(),
  ]);
  expect(published.status()).toBe(200);
  await expect(page.locator("[data-builder-publish]")).toHaveText("Published", { timeout: 60_000 });

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), learner = await context.newPage();
  const requests: string[] = [];
  learner.on("request", (request) => { if (videoHosts.test(new URL(request.url()).hostname)) requests.push(request.url()); });
  // Nothing leaves this machine: frame requests to the embed host are answered locally.
  await context.route(videoHosts, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>video</title>" }));
  await signIn(learner);
  expect((await learner.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const content = await (await learner.request.get(`/api/catalog/${slug}/content`)).json();
  const second = content.lessons[1].id as string;
  expect(content.lessons[1].video).toEqual({ provider: "youtube", id: "dQw4w9WgXcQ" });
  await learner.goto(`/courses/${slug}/learn?lesson=${second}`);
  const aside = learner.locator("aside");
  await expect(aside.getByRole("heading", { name: "Foundations" })).toBeVisible();
  await expect(aside.getByRole("region", { name: "Getting started" }).locator("[data-lesson-link]")).toHaveCount(1);
  await expect(aside.getByRole("region", { name: "Prayer" }).locator("[data-lesson-link]")).toHaveCount(1);
  await expect(learner.locator("p:visible", { hasText: "Lesson 2 of 2" }).first()).toBeVisible();
  await expect(learner.getByRole("button", { name: "Play video" })).toBeVisible();
  await expect(learner.locator("iframe")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1280, 900], [360, 800]] as const) {
    await learner.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await learner.setViewportSize({ width, height });
    await expect(learner.getByRole("button", { name: "Play video" })).toBeVisible();
    await check(learner, "learner-structure", width, scheme);
    await learner.screenshot({ path: `${shots}/learner-structure-${width}-${scheme}.png`, fullPage: true });
    if (width < 1024) {
      // A click before the reloaded page hydrates is lost: open the sheet until it is there.
      await expect(async () => {
        if (!await learner.getByRole("dialog").isVisible()) await learner.getByRole("button", { name: "Lessons" }).click();
        await expect(learner.getByRole("dialog").getByRole("heading", { name: "Foundations" })).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await check(learner, "learner-structure-sheet", width, scheme);
      await learner.screenshot({ path: `${shots}/learner-sheet-${width}-${scheme}.png` });
      await learner.keyboard.press("Escape");
    }
  }
  expect(requests, "a video host was contacted before play").toEqual([]);
  await learner.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await learner.setViewportSize({ width: 1280, height: 900 });
  await learner.getByRole("button", { name: "Play video" }).click();
  const frame = learner.locator("iframe[data-lesson-video-frame]");
  await expect(frame).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0");
  await expect(frame).toHaveAttribute("title", "Video: Praying daily");
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  expect(requests.every((url) => new URL(url).hostname === "www.youtube-nocookie.com")).toBe(true);
  await learner.screenshot({ path: `${shots}/learner-playing-1280-light.png` });
  // A hydration mismatch is ignored only when the dev server also reported a chunk failure in this run ("__webpack_modules__[moduleId] is not a
  // function" or "destination stream errored", noted by scripts/e2e-server.ts): that cut stream, not this page, is then the cause. Anything else fails.
  const devChunkFailure = devFailureSince(await readFile(`${process.env.HARVEST_E2E_MAILBOX}.dev-errors`, "utf8").catch(() => ""), started);
  expect(errors.filter((message) => !(devChunkFailure && message.startsWith("Hydration failed because the server rendered HTML didn't match the client")))).toEqual([]);
});
