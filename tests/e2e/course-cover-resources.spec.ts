import { mkdir, readFile } from "node:fs/promises";
import { deflateSync, crc32 } from "node:zlib";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Courses and products (free): the owner sets a cover on the Details step and attaches a file to a lesson, lists the course in Discover from the Publish
// step; the cover shows on the landing page and the learner view; an enrolled learner opens the lesson's file inside Harvest (FA-9, no download link); a course without files
// shows the empty state. Synthetic data and the loopback storage mock only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const shots = process.env.COURSE_COVER_SHOTS ?? "/tmp/course-cover-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

/** A real 16:9 PNG (gradient), so the picture decodes in the browser. */
function png(width = 320, height = 180) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    raw[at] = (x * 255) / width; raw[at + 1] = (y * 255) / height; raw[at + 2] = 150;
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length); return out;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
/** The dev server renders first and hydrates after: a click before React attaches is lost. */
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("input,textarea,select,button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });
async function openStep(page: Page, name: string) {
  if (page.viewportSize()!.width < 1024) {
    // Phones (M8): the course and download editor's numbered rail.
    await page.locator("[data-layout=rail]").getByRole("button", { name: new RegExp(`^${name}\\b`) }).click();
  } else await page.getByRole("button", { name: new RegExp(`^(Step \\d+ )?${name}`) }).first().click();
}
/** The learner's progress: the side column on wide screens, the bottom drawer from the title row on phones. */
/** The learner's Resources: the side column's tab on wide screens; on phones (FA-6) the course screen's Resources view. */
async function openResources(page: Page) {
  if (page.viewportSize()!.width < 1024) { await page.locator("[data-phone-course]").getByRole("link", { name: "Resources" }).click(); await page.waitForURL(/view=resources/); return; }
  await page.getByRole("tab", { name: "Resources" }).click();
}
/** Phones (FA-6): /learn opens the course screen; a lesson opens from its row. */
async function openFirstLesson(page: Page) {
  if (page.viewportSize()!.width < 1024) { await page.locator("[data-phone-course] [data-lesson-row]").first().click(); await page.waitForURL(/lesson=/); }
}
async function check(page: Page, name: string, width: number, scheme: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      const violations = (await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations;
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      expect(violations, `${name} ${width} ${scheme}`).toEqual([]);
      expect(fits, `${name} ${width} ${scheme} scrolls sideways`).toBe(true);
      return;
    } catch (error) {
      if (attempt >= 2 || !/Execution context was destroyed|navigation/i.test(String(error))) throw error;
      await page.waitForLoadState("load");
    }
  }
}

test("cover, lesson files, learner resources and the Discover switch", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  const started = Date.now();
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  owner.on("pageerror", (error) => errors.push(error.message));
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, stamp = Date.now().toString(36), slug = `walk-${stamp}`, plainSlug = `plain-${stamp}`;
  const created = await (await owner.request.post(`${api}/catalog`, { headers: { origin }, data: { kind: "course", slug, title: "Walking with God", summary: "Daily habits of prayer and Scripture for a life with God.", visibility: "listed",
    sections: [{ title: "Week one", lessons: [{ title: "Prayer", body: body("Talk with God."), published: true }, { title: "Scripture", body: body("Read daily."), published: true, videoUrl: "https://youtu.be/dQw4w9WgXcQ" }] }] } })).json() as { id: string };
  const editor = `/workspaces/${tenant}/products/${created.id}`;

  // Details: upload a cover; it is set at once and previewed from the editor's own cover route.
  await owner.goto(editor);
  await hydrated(owner);
  await owner.locator("#catalog-cover").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: png() });
  // The first upload compiles the file and publication routes on a cold dev server.
  await expect(owner.locator("[data-cover-preview]")).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => owner.locator("[data-cover-preview]").evaluate((image: HTMLImageElement) => image.naturalWidth), { timeout: 60_000 }).toBeGreaterThan(0);
  const item = await (await owner.request.get(`${api}/catalog/${created.id}`)).json() as { coverFileId: string | null; version: number };
  expect(item.coverFileId).toMatch(/^[0-9a-f-]{36}$/);
  expect((await owner.request.get(`${api}/catalog/${created.id}/cover`)).status()).toBe(200);
  // A wrong type is refused before any upload.
  await owner.getByRole("button", { name: "Replace cover image" }).click();
  await owner.locator("#catalog-cover").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  await expect(owner.getByText("Choose a JPEG, PNG or WebP image up to 10 MB.")).toBeVisible();

  // Lessons: attach a new file to lesson 1 from the files dialog, save, and it stays after a reload.
  await openStep(owner, "Lessons");
  await owner.getByRole("button", { name: "Files for lesson 1" }).click();
  const dialog = owner.locator("[data-lesson-files-dialog]");
  await expect(dialog.getByRole("heading", { name: "Files for lesson 1" })).toBeVisible();
  await dialog.getByLabel("Choose a file to upload").setInputFiles({ name: "prayer-guide.txt", mimeType: "text/plain", buffer: Buffer.from("Prayer guide\n".repeat(40)) });
  await expect(dialog.getByRole("list", { name: "Attached files" }).getByText("prayer-guide.txt")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(owner.getByRole("list", { name: "Files of lesson 1" }).getByText("prayer-guide.txt")).toBeVisible();
  // The video link is optional: the text-only lesson saves with no video problem, the video lesson keeps its link.
  // Lesson 1 is a text lesson (no link field until asked); lesson 2 keeps its video.
  await expect(owner.getByLabel("Video link")).toHaveCount(1);
  await expect(owner.getByLabel("Video link")).toHaveValue(/youtu/);
  await expect(owner.getByText("Use a supported video link.")).toHaveCount(0);
  await owner.getByRole("button", { name: "Save draft" }).click();
  await expect(owner.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await owner.reload();
  await hydrated(owner);
  await openStep(owner, "Lessons");
  await expect(owner.getByRole("list", { name: "Files of lesson 1" }).getByText("prayer-guide.txt")).toBeVisible();

  // Publish, then list it in Discover from the Publish step (Eden lists on the marketplace from its Publish step).
  const current = await (await owner.request.get(`${api}/catalog/${created.id}`)).json() as { version: number };
  expect((await owner.request.put(`${api}/catalog/${created.id}/state`, { headers: { origin }, data: { version: current.version, state: "published" } })).status()).toBe(200);
  await owner.reload();
  await hydrated(owner);
  await openStep(owner, "Publish");
  const discover = owner.locator("[data-slot=list-in-discover]");
  await expect(discover.getByRole("switch", { name: "List in Discover" })).toBeEnabled();
  await discover.getByRole("switch", { name: "List in Discover" }).click();
  await expect(discover.getByRole("status")).toHaveText("Saved");
  await expect(discover.getByRole("switch", { name: "List in Discover" })).toBeChecked();
  const listings = await (await owner.request.get(`${api}/discover/listings`)).json() as { items: { type: string; id: string; optIn: boolean }[] };
  expect(listings.items.find((listing) => listing.type === "course" && listing.id === created.id)?.optIn).toBe(true);

  // The about photo (here the same image as the cover) makes the landing gallery two images: cover, then the photo.
  const { landing } = await (await owner.request.get(`${api}/catalog/${created.id}/landing`)).json() as { landing: Record<string, unknown> };
  expect((await owner.request.put(`${api}/catalog/${created.id}/landing`, { headers: { origin }, data: { ...landing, aboutPhotoId: item.coverFileId } })).status()).toBe(200);

  // A second course with no files, for the empty state.
  const plain = await (await owner.request.post(`${api}/catalog`, { headers: { origin }, data: { kind: "course", slug: plainSlug, title: "Plain course", visibility: "unlisted",
    sections: [{ title: "", lessons: [{ title: "Only", body: body("One lesson."), published: true }] }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`${api}/catalog/${plain.id}/state`, { headers: { origin }, data: { version: plain.version, state: "published" } })).status()).toBe(200);

  // Learner: the cover on the landing page and the learner header; the lesson's file and Resources; the empty state on the other course.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), learner = await context.newPage();
  learner.on("pageerror", (error) => errors.push(error.message));
  await signIn(learner);
  await learner.goto(`/courses/${slug}`);
  const gallery = learner.locator("[data-slot=landing-gallery]");
  await expect(gallery.locator("img[data-catalog-cover-image]").first()).toBeVisible();
  await expect(gallery.getByRole("button", { name: /^Show image \d of 2$/ })).toHaveCount(2);
  await expect(gallery.getByRole("button", { name: "Show image 1 of 2" })).toHaveAttribute("aria-current", "true");
  await gallery.getByRole("button", { name: "Show image 2 of 2" }).click();
  await expect(gallery.getByRole("button", { name: "Show image 2 of 2" })).toHaveAttribute("aria-current", "true");
  for (const target of [slug, plainSlug]) expect((await learner.request.post(`/api/catalog/${target}/enrolment`, { headers: { origin } })).status()).toBe(200);
  await learner.goto(`/courses/${slug}/learn`);
  await expect(learner.locator("img[data-catalog-cover-image]")).toBeVisible();
  const lessonFiles = learner.locator("[data-course-resources=lesson]");
  await expect(lessonFiles.getByText("prayer-guide.txt")).toBeVisible();
  // Lesson 1 is text only: complete, with no video box and no warning.
  await expect(learner.locator("[data-lesson-video-facade], [data-lesson-video-frame]")).toHaveCount(0);
  await expect(learner.getByText("Talk with God.")).toBeVisible();
  // Same course shell for both lesson types: a text lesson is one reading column (Eden products-092/093) with the same views and, last, the ministry card.
  await expect(learner.locator("article[data-lesson-kind=text]")).toBeVisible();
  await expect(learner.locator("article [data-course-host]")).toHaveCount(1);
  await expect(learner.locator("aside [data-course-modules]")).toBeVisible();
  // FA-9: lesson files open inside Harvest (no download link); the signed route still serves the bytes the viewer reads.
  expect(await lessonFiles.locator("a[download], a[href*='/attachments/']").count()).toBe(0);
  await lessonFiles.getByRole("button", { name: "Open prayer-guide.txt" }).click();
  await expect(learner.locator("[data-file-viewer] [data-file-view=text]")).toContainText("Prayer guide");
  await learner.locator("[data-file-viewer]").getByRole("button", { name: "Back" }).click();
  const href = ((await (await learner.request.get(`/api/catalog/${slug}/resources`)).json()).items as { downloadHref: string }[])[0].downloadHref;
  expect(href).toMatch(new RegExp(`^/api/catalog/${slug}/lessons/[0-9a-f-]{36}/attachments/[0-9a-f-]{36}\\?grant=`));
  const downloaded = await learner.request.get(href);
  expect(downloaded.status()).toBe(200);
  expect(await downloaded.text()).toContain("Prayer guide");
  await learner.getByRole("link", { name: "Next lesson" }).click();
  await expect(learner.getByRole("heading", { name: "Scripture", level: 2 })).toBeVisible();
  const videoLesson = new URL(learner.url()).pathname + new URL(learner.url()).search;
  await expect(learner.locator("[data-course-resources=lesson]")).toHaveCount(0);
  // Lesson 2 is a video lesson: the pasted link is embedded behind a play button.
  await expect(learner.locator("[data-lesson-video-facade]")).toBeVisible();
  // The kit course detail: player first, then the lesson views and the ministry (with Share); progress and Lessons, Resources and About on the right.
  const article = learner.locator("article[data-lesson-kind=video]");
  await expect(article.locator("[data-course-host]")).toContainText("Grace Church");
  await expect(article.locator("[data-course-about]")).toHaveCount(0);
  await learner.locator("aside").getByRole("tab", { name: "About" }).click();
  await expect(learner.locator("aside [data-course-about]")).toContainText("Daily habits of prayer");
  await learner.locator("aside").getByRole("tab", { name: "Lessons" }).click();
  await expect(learner.locator("aside [data-study-progress]")).toContainText("Lesson 2 of 2");
  await expect(learner.locator("aside [data-lesson-link][aria-current=step]")).toContainText("Scripture");
  await learner.getByRole("tab", { name: "Resources" }).click();
  const resources = learner.locator("[data-course-resources=course]");
  await expect(resources.getByText("prayer-guide.txt")).toBeVisible();
  await expect(resources.getByText(/^Prayer · /)).toBeVisible();
  await learner.goto(`/courses/${plainSlug}/learn`);
  await learner.getByRole("tab", { name: "Resources" }).click();
  await expect(learner.locator("[data-resources-empty]")).toContainText("No files yet");

  const screens: [string, Page, string, () => Promise<void>][] = [
    ["editor-cover", owner, editor, async () => { await hydrated(owner); await expect(owner.locator(owner.viewportSize()!.width < 1024 ? '[data-image-slot="cover"][data-filled]' : "[data-cover-preview]")).toBeVisible(); }],
    ["editor-lesson-files", owner, editor, async () => {
      await hydrated(owner);
      // Phones: a lesson is its own screen, its files in the settings card.
      if (owner.viewportSize()!.width < 1024) { await owner.locator("[data-builder-open]").first().click(); await expect(owner.locator("[data-lesson-settings]")).toContainText("prayer-guide.txt"); return; }
      await openStep(owner, "Lessons"); await expect(owner.locator("[data-lesson-files]").first()).toBeVisible();
    }],
    ["editor-publish-discover", owner, editor, async () => {
      await hydrated(owner);
      if (owner.viewportSize()!.width < 1024) await owner.locator('[data-builder-section="discover"]').click(); else await openStep(owner, "Publish");
      await expect(owner.locator("[data-slot=list-in-discover]")).toBeVisible();
    }],
    ["landing-cover", learner, `/courses/${slug}`, async () => { await expect(learner.locator("img[data-catalog-cover-image]").first()).toBeVisible(); }],
    ["learner-lesson-files", learner, `/courses/${slug}/learn`, async () => { await hydrated(learner); await openFirstLesson(learner); await expect(learner.locator("[data-course-resources=lesson]")).toBeVisible(); }],
    // Phones (FA-6): the lesson screen has the player and its views; the ministry is on the course screen's About view.
    ["learner-video-lesson", learner, videoLesson, async () => { await expect(learner.locator(learner.viewportSize()!.width < 1024 ? "[data-phone-lesson] [data-lesson-video-facade]" : "article[data-lesson-kind=video] [data-course-host]")).toBeVisible(); }],
    ["learner-progress", learner, videoLesson, async () => {
      if (learner.viewportSize()!.width < 1024) { await learner.goto(`/courses/${slug}/learn`); await expect(learner.locator("[data-phone-course-progress]")).toContainText("of 2 lessons complete"); return; }
      await expect(learner.locator("[data-study-progress]:visible")).toContainText("Lesson 2 of 2");
    }],
    ["learner-resources", learner, `/courses/${slug}/learn`, async () => { await hydrated(learner); await openResources(learner); await expect(learner.locator("[data-course-resources=course] li")).toHaveCount(1); }],
    ["learner-resources-empty", learner, `/courses/${plainSlug}/learn`, async () => { await hydrated(learner); await openResources(learner); await expect(learner.locator("[data-resources-empty]")).toBeVisible(); }],
  ];
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1280, 900], [390, 844]] as const) for (const [name, page, path, ready] of screens) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.goto(path);
    // Phones (FA-6): wait for the learner's phone screen (chosen once hydrated) before the checks.
    if (width < 1024 && /\/learn(\?|$)/.test(path)) await expect(page.locator("[data-phone-lesson], [data-phone-course]").first()).toBeVisible();
    await ready();
    await check(page, name, width, scheme);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true });
  }
  const devChunkFailure = (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.dev-errors`, "utf8").catch(() => "")).split("\n")
    .some((line) => Number(line.split(" ", 1)[0]) >= started);
  expect(errors.filter((message) => !(devChunkFailure && message.startsWith("Hydration failed because the server rendered HTML didn't match the client")))).toEqual([]);
});
