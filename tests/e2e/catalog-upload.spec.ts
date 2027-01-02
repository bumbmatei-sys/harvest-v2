import { createHash } from "node:crypto";
import sharp from "sharp";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A download's files on the shared upload: a phone may hand a real file over without a usable type or name ending, and every failure says why and can be
// repeated. Synthetic data and the loopback storage stand-in only.
test("a download's file: odd type and name are accepted, a failure says why and can be tried again", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, `catalog-upload-${Date.now()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "download", slug: `guide-${Date.now().toString(36)}`, title: "Prayer guide", visibility: "unlisted" } })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const input = page.getByLabel("Choose a file to upload").first();
  await expect(page.locator("[data-builder-header]").first()).toBeVisible({ timeout: 60_000 });
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

  await input.setInputFiles({ name: "notes", mimeType: "application/octet-stream", buffer: pdf });
  await expect(page.getByText("notes.pdf").first()).toBeVisible({ timeout: 60_000 });

  await input.setInputFiles({ name: "nothing.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
  await expect(page.getByRole("alert").filter({ hasText: "This file is empty" })).toBeVisible();

  const slot = `**/api/workspaces/${tenant}/files`;
  await page.route(slot, (route) => route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Uploads are paused for a minute." }) }) : route.fallback());
  await input.setInputFiles({ name: "study.pdf", mimeType: "application/pdf", buffer: pdf });
  const alert = page.getByRole("alert").filter({ hasText: /\S/ });
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute(slot);
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("study.pdf").first()).toBeVisible({ timeout: 60_000 });

  // A good beginning and broken content: the crop window closes and says so.
  const broken = Buffer.concat([(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#6c8a7b" } }).png().toBuffer()).subarray(0, 33), Buffer.from("not a picture from here on")]);
  await page.locator('[data-image-slot="cover"] input[type="file"]').first().setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: broken });
  await expect(page.getByRole("alert").filter({ hasText: "This picture could not be opened. Choose another." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use picture" })).toHaveCount(0);

  // The large-photo rule holds here too: 108 million pixels in a file under 10 MB still becomes the cover.
  const large = await sharp({ create: { width: 12_000, height: 9_000, channels: 3, background: "#6c8a7b" }, limitInputPixels: false }).jpeg().toBuffer();
  await page.locator('[data-image-slot="cover"] input[type="file"]').first().setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer: large });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="cover"]').first()).toHaveAttribute("data-filled", "true", { timeout: 120_000 });
});

test("a slow upload that ends after its drawer was closed does not drop a file added meanwhile", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `catalog-late-${Date.now()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "download", slug: `late-${Date.now().toString(36)}`, title: "Prayer guide", visibility: "unlisted" } })).json() as { id: string };
  // A signed upload from the browser must not carry the sign-in helper's forwarded-for header (CORS preflight).
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\ntrailer<<>>\n%%EOF\n`);
  let release: () => void = () => {}, held = false;
  const gate = new Promise<void>((done) => { release = done; });
  await page.route((url) => url.pathname.startsWith("/harvest-files-test/"), async (route) => {
    if (route.request().method() === "PUT" && !held) { held = true; await gate; }
    await route.fallback();
  });
  const openLibrary = async () => {
    await page.locator("[data-builder-add]").click();
    await page.locator('[data-builder-tile="link"]').click();
    return page.getByRole("dialog");
  };
  const first = await openLibrary();
  await first.getByLabel("Choose a file to upload").setInputFiles({ name: "slow.pdf", mimeType: "application/pdf", buffer: pdf("slow") });
  await expect.poll(() => held, { timeout: 60_000 }).toBe(true);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const second = await openLibrary();
  await second.getByLabel("Choose a file to upload").setInputFiles({ name: "quick.pdf", mimeType: "application/pdf", buffer: pdf("quick") });
  await expect(page.locator("[data-builder-block]").filter({ hasText: "quick.pdf" })).toHaveCount(1, { timeout: 60_000 });
  release();
  await expect(page.locator("[data-builder-block]").filter({ hasText: "slow.pdf" })).toHaveCount(1, { timeout: 60_000 });
  await expect(page.locator("[data-builder-block]")).toHaveCount(2);
});

const phone = async (page: import("@playwright/test").Page, name: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `catalog-${name}-${Date.now()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  return tenant;
};
const pdfFile = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n% ${name}\ntrailer<<>>\n%%EOF\n`) });
/** Holds the first transfer to storage until released. */
async function holdFirstUpload(page: import("@playwright/test").Page) {
  let release: () => void = () => {}, held = false;
  const gate = new Promise<void>((done) => { release = done; });
  await page.route((url) => url.pathname.startsWith("/harvest-files-test/"), async (route) => {
    if (route.request().method() === "PUT" && !held) { held = true; await gate; }
    await route.fallback();
  });
  return { held: () => held, release: () => release() };
}
const blocks = (page: import("@playwright/test").Page) => page.locator("[data-builder-block]");
/** The blocks are drawn by the server: a file handed over before React has taken over the field is lost. Nobody can pick a file that fast. */
const fieldReady = (page: import("@playwright/test").Page) => page.waitForFunction(() => {
  const field = document.querySelector('input[type="file"][aria-label="Choose a file to upload"]');
  return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps"));
}, undefined, { timeout: 60_000 });

test("a file still uploading when a new download is saved lands in it, and Undo of a removal keeps what was added meanwhile", async ({ page }) => {
  test.setTimeout(240_000);
  const tenant = await phone(page, "carry");
  await page.goto(`/workspaces/${tenant}/products/new/download`);
  await page.locator("[data-builder-profile]").click();
  await page.getByLabel("Title", { exact: true }).fill("Prayer pack");
  await page.keyboard.press("Escape");
  const gate = await holdFirstUpload(page);
  await page.getByLabel("Choose a file to upload").first().setInputFiles(pdfFile("carried.pdf"));
  await expect.poll(gate.held, { timeout: 60_000 }).toBe(true);
  await page.locator("[data-builder-screen] button[aria-haspopup='menu']").first().click();
  await page.getByRole("menuitem", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.locator("[data-builder-screen]")).toBeVisible();
  gate.release();
  await expect(blocks(page).filter({ hasText: "carried.pdf" })).toHaveCount(1, { timeout: 60_000 });
  await expect.poll(async () => (await (await page.request.get(`/api/workspaces/${tenant}/catalog/${page.url().split("/").pop()}`)).json() as { fileIds: string[] }).fileIds.length, { timeout: 60_000 }).toBe(1);

  // Remove it, add another, then undo: both are there.
  await blocks(page).filter({ hasText: "carried.pdf" }).getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(blocks(page)).toHaveCount(0);
  await page.getByLabel("Choose a file to upload").first().setInputFiles(pdfFile("second.pdf"));
  await expect(blocks(page).filter({ hasText: "second.pdf" })).toHaveCount(1, { timeout: 60_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(blocks(page)).toHaveCount(2);
});

test("a late upload that no longer fits, or whose screen was left, is said to be in Files", async ({ page }) => {
  test.setTimeout(400_000);
  const tenant = await phone(page, "full");
  const api = `/api/workspaces/${tenant}`;
  const ids: string[] = [];
  for (let index = 0; index < 19; index += 1) {
    const bytes = Buffer.from(`file ${index}`);
    const upload = await (await page.request.post(`${api}/files`, { headers: { origin }, data: { name: `n${index}.txt`, mime: "text/plain", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json() as { file: { id: string }; upload: { url: string; headers: Record<string, string> } };
    expect((await page.request.put(upload.upload.url, { headers: upload.upload.headers, data: bytes })).ok()).toBe(true);
    expect((await page.request.post(`${api}/files/${upload.file.id}/confirm`, { headers: { origin } })).ok()).toBe(true);
    ids.push(upload.file.id);
  }
  const made = await (await page.request.post(`${api}/catalog`, { headers: { origin }, data: { kind: "download", slug: `full-${Date.now().toString(36)}`, title: "Full pack", visibility: "unlisted", fileIds: ids.slice(0, 18) } })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  await expect(blocks(page)).toHaveCount(18, { timeout: 60_000 });
  await fieldReady(page);
  const gate = await holdFirstUpload(page);
  await page.getByLabel("Choose a file to upload").first().setInputFiles(pdfFile("late.pdf"));
  await expect.poll(gate.held, { timeout: 60_000 }).toBe(true);
  // The two places left are taken while it is on its way.
  await page.getByLabel("Choose a file to upload").first().setInputFiles(pdfFile("nineteen.pdf"));
  await expect(blocks(page)).toHaveCount(19, { timeout: 60_000 });
  await page.getByLabel("Choose a file to upload").first().setInputFiles(pdfFile("twenty.pdf"));
  await expect(blocks(page)).toHaveCount(20, { timeout: 60_000 });
  gate.release();
  await expect(page.getByText("late.pdf is saved in Files.")).toBeVisible({ timeout: 60_000 });
  await expect(blocks(page)).toHaveCount(20);

  // Removed, its place taken, then undone: nothing else drops out, and the file is said to be in Files.
  await blocks(page).filter({ hasText: "n0.txt" }).getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(blocks(page)).toHaveCount(19);
  await page.getByLabel("Choose a file to upload").first().setInputFiles(pdfFile("again.pdf"));
  await expect(blocks(page)).toHaveCount(20, { timeout: 60_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("n0.txt is saved in Files.")).toBeVisible();
  await expect(blocks(page).filter({ hasText: "again.pdf" })).toHaveCount(1);
  await expect(blocks(page)).toHaveCount(20);
});
