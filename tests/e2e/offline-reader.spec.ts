import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { saysWhichPage } from "./helpers/offline-page";

// Files inside Harvest, online and offline (drawings offline-reader): a sold and a free PDF open in Harvest's reader, are saved, and are read again
// with no internet; they go at sign-out and once access has ended; nobody sees another person's copies. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.OFFLINE_SHOTS ?? "test-results/offline-shots";

/** A 24-page PDF: a coloured cover, then one numbered line on each page. */
function pdf() {
  const pages = 24, contents = (index: number) => index === 0
    ? "0.11 0.31 0.45 rg 0 0 300 420 re f 0.93 0.76 0.5 rg 0 0 300 120 re f 1 1 1 rg BT /F1 30 Tf 30 320 Td (Psalms) Tj ET"
    : `BT /F1 22 Tf 30 360 Td (Page ${index + 1}) Tj ET`;
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${Array.from({ length: pages }, (_, index) => `${4 + index * 2} 0 R`).join(" ")}]/Count ${pages}>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...Array.from({ length: pages }, (_, index) => [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 420]/Contents ${5 + index * 2} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
      `<</Length ${contents(index).length}>>stream\n${contents(index)}\nendstream`]).flat()];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => { const at = body.length; body += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${body}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
}

/** One second of a quiet tone, 8 kHz mono 16-bit PCM. */
function wav(rate = 8000) {
  const data = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 3000), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVEfmt ", 8); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

async function send(page: Page, method: "post" | "put", path: string, data?: unknown) {
  const response = await page.request[method](path, { headers: { origin }, data });
  expect(response.status(), `${method} ${path}`).toBeLessThan(300);
  return response.json();
}

async function seed(owner: Page) {
  const tenant = (await send(owner, "post", "/api/workspaces", { name: "Grace Church", audience: "church" })).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const product = async (title: string, price: boolean) => {
    const data = pdf(), slug = `file-${randomUUID().slice(0, 8)}`;
    const created = await send(owner, "post", `${api}/files`, { name: `${title}.pdf`, mime: "application/pdf", size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" });
    expect((await owner.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
    await send(owner, "post", `${api}/files/${created.file.id}/confirm`);
    const item = await send(owner, "post", `${api}/catalog`, { kind: "download", slug, title, visibility: "public", fileIds: [created.file.id] });
    const published = await send(owner, "put", `${api}/catalog/${item.id}/state`, { version: item.version, state: "published" });
    return { slug, title, id: item.id as string, fileId: created.file.id as string, version: published.version as number, price };
  };
  return { api, free: await product("Morning prayers", false), sold: await product("A month of hope", true) };
}

/** Selling is closed, so a "sold" file is one the person holds and that now carries a price: the same access check every file goes through. */
async function price(owner: Page, api: string, id: string) {
  const { landing } = await (await owner.request.get(`${api}/catalog/${id}/landing`)).json() as { landing: Record<string, unknown> };
  await send(owner, "put", `${api}/catalog/${id}/landing`, { ...landing, price: { cents: 900, currency: "EUR" } });
}

async function person(browser: Browser, width: number, mode: "light" | "dark") {
  const context = await browser.newContext({ viewport: { width, height: width < 1024 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: mode, reducedMotion: "reduce" });
  return context.newPage();
}

async function installWorker(page: Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

async function check(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`).toBe(true);
  await page.screenshot({ path: `${shots}/${name}.png` });
}

/** Sign out where the person finds it: the foot of the computer rail, or the phone's account menu. */
async function signOutHere(page: Page) {
  if (page.viewportSize()!.width >= 1024) await page.locator("[data-rail-sign-out]").click();
  else {
    await page.locator("[data-free-account]").click();
    await page.getByRole("button", { name: "Sign out" }).or(page.getByRole("menuitem", { name: "Sign out" })).click();
  }
}

const savedCount = (page: Page) => page.evaluate(async () => {
  let count = 0;
  for (const name of await caches.keys()) if (name.startsWith("harvest-downloads-")) count += (await (await caches.open(name)).keys()).length;
  return count;
});

test("a course's files and a community-style audio file: the Resources tab, the saved list and the player with no internet", async ({ page: owner, browser }) => {
  test.setTimeout(420_000);
  await mkdir(shots, { recursive: true });
  await signIn(owner);
  const tenant = (await send(owner, "post", "/api/workspaces", { name: "Grace Church", audience: "church" })).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const upload = async (name: string, mime: string, data: Buffer) => {
    const created = await send(owner, "post", `${api}/files`, { name, mime, size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" });
    expect((await owner.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
    await owner.request.post(`${api}/files/${created.file.id}/confirm`, { headers: { origin } });
    return created.file.id as string;
  };
  const guide = await upload("reading-romans.pdf", "application/pdf", pdf()), tone = await upload("morning-worship.txt", "text/plain", wav());
  // The file service takes no audio yet: the disposable database marks this one synthetic row ready and gives it its real type after publishing.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const slug = `course-${randomUUID().slice(0, 8)}`;
  try {
    await admin.query("update files set status = 'ready' where id = $1", [tone]);
    const course = await send(owner, "post", `${api}/catalog`, { kind: "course", slug, title: "Foundations of faith", visibility: "unlisted", sections: [{ title: "Week one", lessons: [
      { title: "Prayer", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Prayer" }] }] }, published: true, attachmentFileIds: [guide, tone] }] }] });
    await send(owner, "put", `${api}/catalog/${course.id}/state`, { version: course.version, state: "published" });
    const definition = (await admin.query<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'files_mime' and conrelid = 'files'::regclass")).rows[0].def;
    await admin.query("alter table files drop constraint files_mime");
    try { await admin.query("update files set name = 'morning-worship.wav', mime = 'audio/wav' where id = $1", [tone]); }
    finally { await admin.query(`alter table files add constraint files_mime ${definition} not valid`); }
  } finally { await admin.end(); }
  const page = await person(browser, 390, "light"), context = page.context();
  await signIn(page);
  await send(page, "post", `/api/catalog/${slug}/enrolment`);
  await page.goto(`/courses/${slug}/learn`);
  await installWorker(page);
  await page.getByRole("link", { name: "Resources", exact: true }).click();
  for (const name of ["reading-romans.pdf", "morning-worship.wav"]) {
    await page.getByRole("button", { name: `Save ${name} offline` }).click();
    await expect(page.getByRole("button", { name: `Remove ${name} from this device` })).toBeVisible();
  }
  await check(page, "course-resources-390-light");
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.locator("[data-offline-file]")).toHaveCount(2);
  await check(page, "off-audio-390-light");
  await page.locator("[data-offline-file]").filter({ hasText: "morning-worship" }).click();
  await expect.poll(() => page.locator("[data-offline-reader] audio").evaluate((audio: HTMLAudioElement) => audio.duration)).toBeGreaterThan(0.5);
  await context.close();
});

for (const [width, mode] of [[390, "light"], [390, "dark"], [1440, "light"], [1440, "dark"]] as const) {
  test(`save, go offline, reopen and read; sign-out removes (${width} ${mode})`, async ({ page: owner, browser }) => {
    test.setTimeout(420_000);
    await mkdir(shots, { recursive: true });
    await signIn(owner);
    const { api, free, sold } = await seed(owner);
    const page = await person(browser, width, mode), context = page.context();
    await signIn(page);
    for (const item of [free, sold]) await send(page, "post", `/api/catalog/${item.slug}/enrolment`);
    await price(owner, api, sold.id);

    await page.goto("/account/resources");
    await installWorker(page);
    // Nothing saved: offline says so.
    await context.setOffline(true);
    await page.goto("/account/resources");
    await saysWhichPage(page, async () => {
      await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
      await expect(page.getByText("Files you save open here.")).toBeVisible();
    });
    await check(page, `none-${width}-${mode}`);
    await context.setOffline(false);
    // The screen goes on by itself; the next address is opened once it has.
    await expect(page).toHaveURL(/\/account\/resources$/);
    await expect(page.getByRole("heading", { name: "You’re offline" })).toHaveCount(0);
    await page.waitForLoadState("load");

    for (const item of [sold, free]) {
      await page.goto(`/account/resources/${item.slug}/${item.fileId}`);
      await expect(page.getByRole("heading", { name: item.title, level: 1 })).toBeVisible();
      await expect(page.getByText("PDF, 24 pages")).toBeVisible();
      await expect(page.locator("main").getByText(/download/i)).toHaveCount(0);
      await page.getByRole("button", { name: "Save offline" }).click();
      await expect(page.getByRole("button", { name: "Remove from device" })).toBeVisible();
    }
    await check(page, `file-${width}-${mode}`);
    await page.getByRole("button", { name: "Open", exact: true }).click();
    const reader = page.getByRole("dialog");
    await expect(reader.locator("canvas[data-pdf-page]")).toHaveCount(24);
    await expect(reader.getByText("1 of 24")).toBeVisible();
    await check(page, `read-${width}-${mode}`);
    // Zoom keeps the place: on page 6, one tap on "+" still shows page 6 where it was.
    const region = reader.locator("[data-pdf-pages]"), sixth = reader.locator("canvas[data-pdf-page='6']");
    const below = () => region.evaluate((view) => (view.querySelector("[data-pdf-page='6']")!.getBoundingClientRect().top - view.getBoundingClientRect().top - view.clientHeight / 3) / view.querySelector("[data-pdf-page='6']")!.getBoundingClientRect().height);
    await region.evaluate((view) => { view.scrollTop += view.querySelector("[data-pdf-page='6']")!.getBoundingClientRect().top - view.getBoundingClientRect().top - view.clientHeight / 4; });
    await expect(reader.getByText("6 of 24")).toBeVisible();
    const before = await below(), size = (await sixth.boundingBox())!.width;
    await reader.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(async () => (await sixth.boundingBox())!.width).toBeGreaterThan(size * 1.4);
    expect(Math.abs(await below() - before)).toBeLessThan(0.03);
    await expect(reader.getByText("6 of 24")).toBeVisible();
    await page.screenshot({ path: `${shots}/zoomed-${width}-${mode}.png` });

    // With no internet, reopening Harvest shows what was saved, and each file reads.
    await context.setOffline(true);
    await page.goto("/");
    await saysWhichPage(page, async () => {
      await expect(page.getByRole("heading", { name: "Saved files" })).toBeVisible();
      await expect(page.locator("[data-offline-file]")).toHaveCount(2);
    });
    await check(page, `off-${width}-${mode}`);
    await page.locator("[data-offline-file]").filter({ hasText: sold.title }).click();
    await expect(page.locator("[data-offline-reader] canvas[data-pdf-page]")).toHaveCount(24);
    await expect(page.getByText("1 of 24")).toBeVisible();
    await check(page, `off-read-${width}-${mode}`);
    await page.goBack();
    await expect(page.locator("[data-offline-file]")).toHaveCount(2);
    await page.locator("[data-offline-file]").filter({ hasText: free.title }).click();
    await expect(page.locator("[data-offline-reader] canvas[data-pdf-page]")).toHaveCount(24);

    // Back online, signing out takes every copy with it.
    await context.setOffline(false);
    await page.goto("/account/resources");
    expect(await savedCount(page)).toBe(2);
    await page.goto("/account/learning");
    await signOutHere(page);
    await page.waitForURL(/\/(discover|sign-in|resources\/start)/);
    await page.waitForLoadState("networkidle");
    await expect.poll(() => savedCount(page)).toBe(0);
    await context.setOffline(true);
    await page.goto("/account/resources");
    await saysWhichPage(page, () => expect(page.getByText("Files you save open here.")).toBeVisible());
    await context.close();
  });
}

test("a copy goes once access has ended, and another person never sees it", async ({ page: owner, browser }) => {
  test.setTimeout(420_000);
  await signIn(owner);
  const { api, free, sold } = await seed(owner);
  const page = await person(browser, 390, "light"), context = page.context();
  await signIn(page);
  for (const item of [free, sold]) await send(page, "post", `/api/catalog/${item.slug}/enrolment`);
  await page.goto("/account/resources");
  await installWorker(page);
  for (const item of [free, sold]) {
    await page.goto(`/account/resources/${item.slug}/${item.fileId}`);
    await page.getByRole("button", { name: "Save offline" }).click();
    await expect(page.getByRole("button", { name: "Remove from device" })).toBeVisible();
  }
  expect(await savedCount(page)).toBe(2);
  // The ministry takes one item down: the next check with internet removes that copy only.
  await send(owner, "put", `${api}/catalog/${sold.id}/state`, { version: sold.version, state: "draft" });
  await page.goto("/account/resources");
  await expect.poll(() => savedCount(page)).toBe(1);
  // The session ends without sign-out: the copy stays on the device but is shown to nobody.
  await context.clearCookies();
  await page.goto("/sign-in");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("harvest-offline-owner"))).toBeNull();
  await context.setOffline(true);
  await page.goto("/account/resources");
  await saysWhichPage(page, () => expect(page.getByText("Files you save open here.")).toBeVisible());
  await context.setOffline(false);
  // The screen goes on by itself; signing in starts once it has.
  await expect(page.getByRole("heading", { name: "You’re offline" })).toHaveCount(0);
  await page.waitForLoadState("load");
  // Someone else signs in on the same device: the first person's copy is deleted.
  await signIn(page);
  await page.goto("/account/resources");
  await expect.poll(() => savedCount(page)).toBe(0);
  await context.close();
});
