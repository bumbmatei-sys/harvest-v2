import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { deflateSync, crc32 } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import type { BrowserContextOptions } from "@playwright/test";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// FA-7 (free personal app): Library > Resources lists the files of the person's own courses and downloads; a resource opens full screen with a
// preview, details, Open (the FA-9 in-app viewer, no download) and Save offline; Downloads lists the copies saved on this device (browser Cache Storage) and Remove deletes only the copy.
// Phones at 390 and 360 in light and dark (axe, 44px targets, no sideways scroll); the desktop Library at 1440 is unchanged. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.FA7_SHOTS ?? "test-results/fa7-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

function png(width = 96, height = 64) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    raw[at] = (x * 255) / width; raw[at + 1] = 120; raw[at + 2] = (y * 255) / height;
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length); return out;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const rhythm = Buffer.from("A simple rhythm\n\nPause and notice where you are.\nGive thanks for one good thing.\n");

async function upload(page: Page, tenant: string, name: string, mime: string, data: Buffer) {
  const created = await (await page.request.post(`/api/workspaces/${tenant}/files`, { headers: { origin },
    data: { name, mime, size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/files/${created.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);
  return created.file.id as string;
}
async function publish(page: Page, tenant: string, data: Record<string, unknown>) {
  const created = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data })).json() as { id: string; version: number };
  expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);
}
async function scheme(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, colorScheme);
}
async function check(page: Page, name: string, width: number, mode: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${mode} scrolls sideways`).toBe(true);
  if (width < 1024) expect(await smallTouchTargets(page, { scope: "main", heightOnly: true }), `${name} ${width} ${mode} small targets`).toEqual([]);
}
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${shots}/${name}.png` });
}
async function phone(browser: Browser, width: number, storageState?: BrowserContextOptions["storageState"]) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", storageState });
  return context.newPage();
}

test("Library Resources and Downloads on phones", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), course = `faith-${stamp}`, guide = `guide-${stamp}`, other = `other-${stamp}`;
  const text = await upload(owner, tenant, "prayer-rhythm.txt", "text/plain", rhythm);
  const picture = await upload(owner, tenant, "prayer-map.png", "image/png", png());
  const workbook = await upload(owner, tenant, "study-guide.pdf", "application/pdf", pdf);
  const hidden = await upload(owner, tenant, "not-yours.pdf", "application/pdf", pdf);
  await publish(owner, tenant, { kind: "course", slug: course, title: "Foundations of faith", visibility: "unlisted", sections: [{ title: "Week one", lessons: [
    { title: "Prayer", body: body("Prayer"), published: true, attachmentFileIds: [text, picture] }] }] });
  await publish(owner, tenant, { kind: "download", slug: guide, title: "Bible study guide", visibility: "unlisted", fileIds: [workbook] });
  // Not enrolled: never in the learner's Library.
  await publish(owner, tenant, { kind: "download", slug: other, title: "Someone else's", visibility: "unlisted", fileIds: [hidden] });

  // The learner, signed in on a 390px phone.
  let page = await phone(browser, 390);
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  await page.goto("/account/resources");
  await expect(page.getByRole("heading", { name: "Resources", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No resources yet" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "resources empty", 390, mode); }
  await scheme(page, "light");
  await shot(page, "resources-empty-390-light");

  for (const slug of [course, guide]) expect((await page.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  // A copy left by an earlier person whose session ended without sign-out: opening the Library deletes it.
  await page.evaluate(async () => { await (await caches.open("harvest-downloads-earlier-person")).put("/offline-files/old", new Response("old")); });
  await page.goto("/account/resources");
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes("harvest-downloads-earlier-person"))).toBe(false);
  const rows = page.locator("[data-resource]");
  await expect(rows).toHaveCount(3);
  await expect(page.getByText("3 files")).toBeVisible();
  await expect(page.getByText("not-yours.pdf")).toHaveCount(0);
  await expect(rows.first()).toContainText("Foundations of faith");
  // The Library tab's dock shows Resources as the open page.
  await expect(page.locator("[data-free-phone-header] [aria-current=page]").filter({ hasText: "Resources" })).toBeVisible();
  // Library's four pills open built screens (free app follow-ups, 12 Dec 2026): none leads to Coming soon.
  const libraryPills = page.locator("[data-free-phone-header]").getByRole("navigation", { name: "Sections" }).getByRole("link");
  expect(await libraryPills.evaluateAll((links) => links.map((link) => [link.textContent?.trim(), link.getAttribute("href")]))).toEqual([
    ["My learning", "/account/learning"], ["Notes", "/account/notes"], ["Resources", "/account/resources"], ["Downloads", "/account/downloads"]]);
  await page.getByRole("button", { name: "Media", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Documents" }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search resources" }).fill("study");
  await expect(rows).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search resources" }).fill("");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "resources", 390, mode); await shot(page, `resources-390-${mode}`); }
  await scheme(page, "light");

  // The text resource full screen: back button, preview of its words, details, Save offline.
  await page.getByRole("link", { name: "Open prayer-rhythm.txt" }).click();
  await expect(page.getByRole("heading", { name: "prayer-rhythm.txt", level: 1 })).toBeVisible();
  await expect(page.getByTestId("resource-detail-header")).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toHaveCount(0);
  await expect(page.locator("[data-resource-preview=text]")).toContainText("Give thanks for one good thing.");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "resource detail", 390, mode); await shot(page, `resource-detail-390-${mode}`); }
  await scheme(page, "light");
  await page.getByRole("button", { name: "Details" }).click();
  const details = page.locator("[data-resource-details]");
  await expect(details).toContainText("text/plain");
  await expect(details).toContainText("Prayer");
  await expect(details).toContainText("Not saved");
  await expect(details.getByRole("link", { name: "Foundations of faith" })).toHaveAttribute("href", new RegExp(`/courses/${course}/learn\\?lesson=`));
  await page.getByRole("button", { name: "Save offline" }).click();
  await expect(page.getByRole("button", { name: "Remove from device" })).toBeVisible();
  await expect(details).toContainText("Saved");
  await check(page, "resource details saved", 390, "light");
  await shot(page, "resource-details-390-light");
  // The copy is in Cache Storage, under the person's own cache, with the file's bytes.
  expect(await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("harvest-downloads-"));
    const cache = await caches.open(names[0]);
    const [request] = await cache.keys();
    return [names.length, await (await cache.match(request))!.text()];
  })).toEqual([1, rhythm.toString()]);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/account\/resources$/);
  await expect(page.locator("[data-resource]").filter({ hasText: "prayer-rhythm.txt" })).toContainText("On this device");

  // The image resource previews the picture; the product file opens only (no device copy for product files yet).
  await page.getByRole("link", { name: "Open prayer-map.png" }).click();
  await expect(page.locator("img[data-resource-preview=image]")).toBeVisible();
  expect(await page.locator("img[data-resource-preview=image]").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(96);
  await page.goBack();
  await page.getByRole("link", { name: "Open study-guide.pdf" }).click();
  await expect(page.getByRole("button", { name: "Open" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save offline" })).toHaveCount(0);
  await expect(page.getByText("No preview for this file")).toBeVisible();

  // Downloads: one saved file, its size, search, and Remove keeps the Library resource.
  await page.goto("/account/downloads");
  await expect(page.getByRole("heading", { name: "Downloads", level: 1 })).toBeVisible();
  await expect(page.getByText("1 saved file")).toBeVisible();
  await expect(page.locator("[data-download]")).toHaveCount(1);
  await expect(page.locator("[data-free-phone-header] [aria-current=page]").filter({ hasText: "Downloads" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search downloads" }).fill("nothing here");
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search downloads" }).fill("");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "downloads", 390, mode); await shot(page, `downloads-390-${mode}`); }
  await scheme(page, "light");
  await page.getByRole("button", { name: "Remove prayer-rhythm.txt from this device" }).click();
  await expect(page.getByRole("heading", { name: "No saved files" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "downloads empty", 390, mode); await shot(page, `downloads-empty-390-${mode}`); }
  await scheme(page, "light");
  await page.goto("/account/resources");
  await expect(page.locator("[data-resource]")).toHaveCount(3);
  await expect(page.getByText("On this device")).toHaveCount(0);

  // Someone else's file is not found, even by its address.
  expect((await page.request.get(`/account/resources/${other}/${hidden}`)).status()).toBe(404);

  // 360px: the same screens fit, light and dark.
  const state = await page.context().storageState();
  await page.context().close();
  page = await phone(browser, 360, state);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/account/resources");
  await expect(page.locator("[data-resource]")).toHaveCount(3);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "resources", 360, mode); await shot(page, `resources-360-${mode}`); }
  await page.getByRole("link", { name: "Open prayer-rhythm.txt" }).click();
  await expect(page.locator("[data-resource-preview=text]")).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "resource detail", 360, mode); await shot(page, `resource-detail-360-${mode}`); }
  await page.goto("/account/downloads");
  await expect(page.getByRole("heading", { name: "No saved files" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "downloads", 360, mode); }

  // Desktop 1440: the Library rail entry still opens My learning, and its page is unchanged (no phone dock or header).
  await page.setViewportSize({ width: 1440, height: 900 });
  await scheme(page, "light");
  await page.goto("/account/learning");
  await expect(page.getByRole("heading", { name: "Your learning", level: 1 })).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await expect(page.locator("[data-free-phone-header]")).toBeHidden();
  await page.goto("/account/resources");
  await expect(page.locator("[data-resource]")).toHaveCount(3);
  await check(page, "resources", 1440, "light");
  await shot(page, "resources-1440-light");
  await page.context().close();
  expect(errors).toEqual([]);
});

// Free app follow-ups (12 Dec 2026): signing in on a shared device deletes other people's offline copies at once, before any Library screen opens.
test("signing in removes other people's offline copies", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phone(browser, 390), email = `fa7-shared-${createHash("sha256").update(String(Date.now())).digest("hex").slice(0, 12)}@example.test`;
  const [a, b, c] = createHash("sha256").update(email).digest();
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
  await page.goto("/sign-in?personal=1");
  await page.evaluate(async () => { await (await caches.open("harvest-downloads-earlier-person")).put("/offline-files/old", new Response("old")); });
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).find((mail) => mail.to === email)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  // The sixth digit signs in by itself (decision G8); no second click.
  await page.locator("#code").pressSequentially(code);
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 60_000 });
  expect(page.url()).not.toMatch(/\/account\/(resources|downloads)/);
  expect(await page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("harvest-downloads-")))).toEqual([]);
  await page.context().close();
});
