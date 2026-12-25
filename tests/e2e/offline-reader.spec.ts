import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Files inside Harvest, online and offline (drawings offline-reader): a sold and a free PDF open in Harvest's reader, are saved, and are read again
// with no internet; they go at sign-out and once access has ended; nobody sees another person's copies. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.OFFLINE_SHOTS ?? "test-results/offline-shots";

/** A two-page PDF with one line of text on each page. */
function pdf() {
  const page = (content: number) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 420]/Contents ${content} 0 R/Resources<</Font<</F1 7 0 R>>>>>>`;
  const stream = (text: string) => { const s = `BT /F1 22 Tf 30 360 Td (${text}) Tj ET`; return `<</Length ${s.length}>>stream\n${s}\nendstream`; };
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>", page(5), page(6), stream("First page"), stream("Second page"), "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => { const at = body.length; body += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${body}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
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
    await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
    await expect(page.getByText("Files you save open here.")).toBeVisible();
    await check(page, `none-${width}-${mode}`);
    await context.setOffline(false);

    for (const item of [sold, free]) {
      await page.goto(`/account/resources/${item.slug}/${item.fileId}`);
      await expect(page.getByRole("heading", { name: item.title, level: 1 })).toBeVisible();
      await expect(page.getByText("PDF, 2 pages")).toBeVisible();
      await expect(page.locator("main").getByText(/download/i)).toHaveCount(0);
      await page.getByRole("button", { name: "Save offline" }).click();
      await expect(page.getByRole("button", { name: "Remove from device" })).toBeVisible();
    }
    await check(page, `file-${width}-${mode}`);
    await page.getByRole("button", { name: "Open", exact: true }).click();
    const reader = page.getByRole("dialog");
    await expect(reader.locator("canvas[data-pdf-page]")).toHaveCount(2);
    await expect(reader.getByText("1 of 2")).toBeVisible();
    await check(page, `read-${width}-${mode}`);

    // With no internet, reopening Harvest shows what was saved, and each file reads.
    await context.setOffline(true);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Saved files" })).toBeVisible();
    await expect(page.locator("[data-offline-file]")).toHaveCount(2);
    await check(page, `off-${width}-${mode}`);
    await page.locator("[data-offline-file]").filter({ hasText: sold.title }).click();
    await expect(page.locator("[data-offline-reader] canvas[data-pdf-page]")).toHaveCount(2);
    await expect(page.getByText("1 of 2")).toBeVisible();
    await check(page, `off-read-${width}-${mode}`);
    await page.goBack();
    await expect(page.locator("[data-offline-file]")).toHaveCount(2);
    await page.locator("[data-offline-file]").filter({ hasText: free.title }).click();
    await expect(page.locator("[data-offline-reader] canvas[data-pdf-page]")).toHaveCount(2);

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
    await expect(page.getByText("Files you save open here.")).toBeVisible();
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
  await expect(page.getByText("Files you save open here.")).toBeVisible();
  await context.setOffline(false);
  // Someone else signs in on the same device: the first person's copy is deleted.
  await signIn(page);
  await page.goto("/account/resources");
  await expect.poll(() => savedCount(page)).toBe(0);
  await context.close();
});
