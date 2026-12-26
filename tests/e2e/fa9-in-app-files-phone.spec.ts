import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { deflateSync, crc32 } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import type { BrowserContextOptions } from "@playwright/test";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// FA-9 (in-app only files): every course file opens inside Harvest with no download link or button. PDF pages render with pdf.js, an image opens
// full screen with zoom, video and audio play in the in-app player, text shows as text and any other type shows an "Opens in Harvest only" card.
// Save offline still keeps the copy in Cache Storage, and the viewer reads it with no connection. Phones at 390 and 360 in light and dark (axe,
// 44px targets, no sideways scroll); desktop 1440 shows the same viewer in a side sheet. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.FA9_SHOTS ?? "test-results/fa9-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

function png(width = 160, height = 120) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    raw[at] = (x * 255) / width; raw[at + 1] = 140; raw[at + 2] = (y * 255) / height;
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length); return out;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
/** A real two-page PDF (one line of text per page) with a correct cross-reference table. */
function pdf() {
  const page = (contents: number) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents ${contents} 0 R/Resources<</Font<</F1 7 0 R>>>>>>`;
  const stream = (text: string) => { const data = `BT /F1 22 Tf 30 340 Td (${text}) Tj ET`; return `<</Length ${data.length}>>stream\n${data}\nendstream`; };
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>", page(4), stream("Week one study"), page(6), stream("Week two study"),
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => { const at = out.length; out += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
/** One second of a quiet 440 Hz tone, 8 kHz mono 16-bit PCM. */
function wav(seconds = 1, rate = 8000) {
  const samples = seconds * rate, data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 3000), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8); header.write("fmt ", 12); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
/** A short synthetic WebM video recorded in the browser from a canvas (no media file is kept in the repository). */
async function webm(page: Page) {
  const base64 = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 160, height: 90 });
    const context = canvas.getContext("2d")!;
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: "video/webm" });
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    const done = new Promise((resolve) => { recorder.onstop = resolve; });
    let frame = 0;
    const draw = () => { context.fillStyle = `hsl(${(frame++ * 12) % 360} 60% 50%)`; context.fillRect(0, 0, 160, 90); if (recorder.state === "recording") requestAnimationFrame(draw); };
    recorder.start(); draw();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    recorder.stop(); await done;
    const bytes = new Uint8Array(await new Blob(parts, { type: "video/webm" }).arrayBuffer());
    let text = ""; for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  return Buffer.from(base64, "base64");
}

async function upload(page: Page, tenant: string, name: string, mime: string, data: Buffer) {
  const created = await (await page.request.post(`/api/workspaces/${tenant}/files`, { headers: { origin },
    data: { name, mime, size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/files/${created.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);
  return created.file.id as string;
}
async function publish(page: Page, tenant: string, data: Record<string, unknown>) {
  const response = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data });
  expect(response.status(), await response.text()).toBeLessThan(300);
  const created = await response.json() as { id: string; version: number };
  expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);
}
async function scheme(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, colorScheme);
}
async function check(page: Page, name: string, width: number, mode: string, scope = "main") {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${mode} scrolls sideways`).toBe(true);
  if (width < 1024) expect(await smallTouchTargets(page, { scope, heightOnly: scope === "main" }), `${name} ${width} ${mode} small targets`).toEqual([]);
}
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${shots}/${name}.png` });
}
async function phone(browser: Browser, width: number, storageState?: BrowserContextOptions["storageState"]) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", storageState });
  return context.newPage();
}
/** No link anywhere on the page hands a file to the browser to save. */
async function noDownloads(page: Page) {
  expect(await page.locator("a[download]").count()).toBe(0);
  expect(await page.getByRole("link", { name: /^Download / }).count()).toBe(0);
}

test("course files open only inside Harvest: PDF, image, video, audio, text and other types", async ({ page: owner, browser }) => {
  test.skip(browser.browserType().name() === "webkit", "The sample video is recorded with MediaRecorder, which Linux WebKit does not have.");
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), course = `files-${stamp}`;
  const guide = await upload(owner, tenant, "study-guide.pdf", "application/pdf", pdf());
  const picture = await upload(owner, tenant, "prayer-map.png", "image/png", png());
  const notes = await upload(owner, tenant, "prayer-rhythm.txt", "text/plain", Buffer.from("A simple rhythm\n\nGive thanks for one good thing.\n"));
  // The file service accepts images, PDFs and text only today; video, audio and other types are seeded as stored bytes with their type set directly
  // on the synthetic test database (the viewer is ready for them when lesson media uploads arrive).
  const talkBytes = await webm(owner), toneBytes = wav(), zipBytes = Buffer.from("PK\u0005\u0006" + "\u0000".repeat(18), "latin1");
  const talk = await upload(owner, tenant, "welcome-talk.txt", "text/plain", talkBytes);
  const tone = await upload(owner, tenant, "evening-prayer.txt", "text/plain", toneBytes);
  const archive = await upload(owner, tenant, "songs.txt", "text/plain", zipBytes);
  // Their bytes are not text, so the upload check holds them back; the disposable database marks the three synthetic rows ready.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  await admin.query("update files set status = 'ready' where id = any($1::uuid[])", [[talk, tone, archive]]);
  await publish(owner, tenant, { kind: "course", slug: course, title: "Foundations of faith", visibility: "unlisted", sections: [{ title: "Week one", lessons: [
    { title: "Prayer", body: body("Prayer"), published: true, attachmentFileIds: [guide, picture, notes, talk, tone, archive] }] }] });
  // After publishing (the catalogue accepts only the file service's types as attachments), the stored rows get their real type.
  try {
    // The type check allows only the file service's types: it is lifted for these three synthetic rows and put back at once (NOT VALID keeps it for
    // every new or changed row) on this disposable test database.
    const definition = (await admin.query<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'files_mime' and conrelid = 'files'::regclass")).rows[0].def;
    await admin.query("alter table files drop constraint files_mime");
    try {
      for (const [id, name, mime] of [[talk, "welcome-talk.webm", "video/webm"], [tone, "evening-prayer.wav", "audio/wav"], [archive, "songs.zip", "application/zip"]] as const) {
        await admin.query("update files set name = $2, mime = $3 where id = $1", [id, name, mime]);
      }
    } finally { await admin.query(`alter table files add constraint files_mime ${definition} not valid`); }
  } finally { await admin.end(); }

  // The learner on a 390px phone.
  let page = await phone(browser, 390);
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  expect((await page.request.post(`/api/catalog/${course}/enrolment`, { headers: { origin } })).status()).toBe(200);
  await page.goto("/account/resources");
  await expect(page.locator("[data-resource]")).toHaveCount(6);
  await noDownloads(page);

  // PDF: Open shows its pages inside Harvest, full screen with the back button; zoom in; no download anywhere.
  await page.getByRole("link", { name: "Open study-guide.pdf" }).click();
  await expect(page.getByRole("heading", { name: "study-guide", level: 1 })).toBeVisible();
  await noDownloads(page);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const viewer = page.locator("[data-file-viewer]");
  await expect(viewer).toHaveAttribute("data-file-viewer", "pdf");
  await expect(viewer.locator("[data-pdf-viewer=ready]")).toBeVisible();
  await expect(viewer.locator("canvas[data-pdf-page]")).toHaveCount(2);
  await expect(viewer.locator("[data-pdf-count]")).toHaveText("1 of 2");
  await expect(viewer.getByTestId("file-viewer-header")).toContainText("study-guide");
  // The first page is drawn (not blank).
  await expect.poll(() => viewer.locator("canvas[data-pdf-page='1']").evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let dark = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 100) dark++;
    return dark;
  })).toBeGreaterThan(50);
  const box = await viewer.boundingBox();
  expect(box?.width).toBe(390);
  await noDownloads(page);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "pdf viewer", 390, mode, "[data-file-viewer]"); await shot(page, `pdf-viewer-390-${mode}`); }
  await scheme(page, "light");
  const before = await viewer.locator("canvas[data-pdf-page='1']").evaluate((canvas) => canvas.getBoundingClientRect().width);
  await viewer.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => viewer.locator("canvas[data-pdf-page='1']").evaluate((canvas) => canvas.getBoundingClientRect().width)).toBeGreaterThan(before * 1.4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(page, "pdf-viewer-zoomed-390-light");
  await viewer.getByRole("button", { name: "Back", exact: true }).click();
  await expect(viewer).toHaveCount(0);

  // Save offline still works, and the viewer then opens the device copy with no connection.
  await page.getByRole("button", { name: "Save offline" }).click();
  await expect(page.getByRole("button", { name: "Remove from device" })).toBeVisible();
  expect(await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("harvest-downloads-"));
    const cache = await caches.open(names[0]);
    return (await cache.keys()).length;
  })).toBe(1);
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(viewer.locator("canvas[data-pdf-page]")).toHaveCount(2);
  await viewer.getByRole("button", { name: "Back", exact: true }).click();
  await page.context().setOffline(false);

  // Image: the viewer shows it; tapping opens it full screen with zoom.
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open prayer-map.png" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(viewer).toHaveAttribute("data-file-viewer", "image");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "image viewer", 390, mode, "[data-file-viewer]"); await shot(page, `image-viewer-390-${mode}`); }
  await scheme(page, "light");
  await viewer.getByRole("button", { name: "View prayer-map" }).click();
  const popup = page.locator("[data-image-popup]");
  await expect(popup.locator("img[data-image-popup-image]")).toBeVisible();
  expect(await popup.locator("img[data-image-popup-image]").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(160);
  expect(await popup.locator("img[data-image-popup-image]").getAttribute("draggable")).toBe("false");
  await check(page, "image full screen", 390, "light", "[data-image-popup]");
  await shot(page, "image-full-screen-390-light");
  await popup.getByRole("button", { name: "Zoom in" }).click();
  await expect(popup.locator("img[data-image-popup-image]")).toHaveAttribute("data-zoom", "1.5");
  await shot(page, "image-zoomed-390-light");
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toHaveCount(0);
  await viewer.getByRole("button", { name: "Back", exact: true }).click();
  await noDownloads(page);

  // Video: plays in the in-app player (no native download control).
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open welcome-talk.webm" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(viewer).toHaveAttribute("data-file-viewer", "video");
  const video = viewer.locator("video");
  await expect(video).toHaveAttribute("controlslist", /nodownload/);
  expect(await video.getAttribute("controls")).toBeNull();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThan(0);
  await viewer.locator("[data-file-player-controls]").getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0);
  await viewer.locator("[data-file-player-controls]").getByRole("button", { name: "Pause", exact: true }).click();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "video viewer", 390, mode, "[data-file-viewer]"); await shot(page, `video-viewer-390-${mode}`); }
  await scheme(page, "light");
  await viewer.getByRole("button", { name: "Back", exact: true }).click();

  // Audio: the same player.
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open evening-prayer.wav" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(viewer).toHaveAttribute("data-file-viewer", "audio");
  const audio = viewer.locator("audio");
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.duration)).toBeGreaterThan(0.5);
  await viewer.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);
  await viewer.getByRole("button", { name: "Pause", exact: true }).click();
  await check(page, "audio viewer", 390, "light", "[data-file-viewer]");
  await shot(page, "audio-viewer-390-light");
  await viewer.getByRole("button", { name: "Back", exact: true }).click();

  // Text shows as text; any other type shows the in-app only card, with no download and no hand-over to another app.
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open prayer-rhythm.txt" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(viewer.locator("[data-file-view=text]")).toContainText("Give thanks for one good thing.");
  await viewer.getByRole("button", { name: "Back", exact: true }).click();
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open songs.zip" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(viewer.locator("[data-file-view=other]")).toContainText("Opens in Harvest only");
  await noDownloads(page);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "other type", 390, mode, "[data-file-viewer]"); await shot(page, `other-type-390-${mode}`); }
  await scheme(page, "light");
  await viewer.getByRole("button", { name: "Back", exact: true }).click();

  // The learner's lesson files: Open instead of Download, and the same viewer.
  const lesson = (await (await page.request.get(`/api/catalog/${course}/resources`)).json()).items[0].lessonId as string;
  await page.goto(`/courses/${course}/learn?lesson=${lesson}`);
  const lessonFiles = page.locator("[data-course-resources=lesson]");
  await expect(lessonFiles.getByRole("button", { name: "Open study-guide.pdf" })).toBeVisible();
  await noDownloads(page);
  await check(page, "lesson files", 390, "light");
  await shot(page, "lesson-files-390-light");
  await lessonFiles.getByRole("button", { name: "Open study-guide.pdf" }).click();
  await expect(viewer.locator("canvas[data-pdf-page]")).toHaveCount(2);
  await viewer.getByRole("button", { name: "Back", exact: true }).click();

  // 360px: the viewer fits, light and dark.
  const state = await page.context().storageState();
  await page.context().close();
  page = await phone(browser, 360, state);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open study-guide.pdf" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const small = page.locator("[data-file-viewer]");
  await expect(small.locator("canvas[data-pdf-page]")).toHaveCount(2);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "pdf viewer", 360, mode, "[data-file-viewer]"); await shot(page, `pdf-viewer-360-${mode}`); }
  await small.getByRole("button", { name: "Back", exact: true }).click();
  await page.goto("/account/resources");
  await page.getByRole("link", { name: "Open welcome-talk.webm" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(small.locator("video")).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "video viewer", 360, mode, "[data-file-viewer]"); await shot(page, `video-viewer-360-${mode}`); }
  await small.getByRole("button", { name: "Back", exact: true }).click();

  // Desktop 1440: the course's lesson files open in the same viewer as a side sheet; no download link.
  await page.setViewportSize({ width: 1440, height: 900 });
  await scheme(page, "light");
  await page.goto(`/courses/${course}/learn?lesson=${lesson}`);
  const desktopFiles = page.locator("[data-course-resources=lesson]");
  await expect(desktopFiles.getByRole("button", { name: "Open prayer-map.png" })).toBeVisible();
  await noDownloads(page);
  await desktopFiles.getByRole("button", { name: "Open study-guide.pdf" }).click();
  await expect(small.locator("canvas[data-pdf-page]")).toHaveCount(2);
  expect((await small.boundingBox())!.width).toBeLessThan(1000);
  await check(page, "pdf viewer", 1440, "light");
  await shot(page, "pdf-viewer-1440-light");
  await scheme(page, "dark");
  await check(page, "pdf viewer", 1440, "dark");
  await shot(page, "pdf-viewer-1440-dark");
  await scheme(page, "light");
  await small.getByRole("button", { name: "Back", exact: true }).click();
  await desktopFiles.getByRole("button", { name: "Open prayer-map.png" }).click();
  await small.getByRole("button", { name: "View prayer-map.png" }).click();
  await expect(page.locator("[data-image-popup] img[data-image-popup-image]")).toBeVisible();
  await check(page, "image full screen", 1440, "light");
  await shot(page, "image-full-screen-1440-light");
  await page.context().close();
  expect(errors).toEqual([]);
});
