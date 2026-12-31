import sharp from "sharp";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A picture leaves the device without what the camera hid in it, and closing the picker while it uploads chooses nothing. Synthetic pictures only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const note = "GPSNOTE-48.137N-11.575E";

/** A real JPEG made by the browser, with an EXIF segment holding the note put after its first marker. */
async function photoWithPlace(page: Page) {
  const plain = Buffer.from(await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 20 });
    canvas.getContext("2d")!.fillRect(0, 0, 20, 20);
    const blob = await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!), "image/jpeg", 0.9));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }));
  const body = Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from(note)]);
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, 0, body.length + 2]), body]);
  return Buffer.concat([plain.subarray(0, 2), segment, plain.subarray(2)]);
}
async function setup(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Picture Church", audience: "church" } })).json()).tenantId as string;
  // A signed upload from the browser must not carry the sign-in helper's forwarded-for header (CORS preflight).
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/home?settings=ministry/church`);
  const content = page.getByRole("dialog", { name: "Settings", exact: true }).locator("[data-settings-content]");
  const card = content.locator('[data-church-picture="cover"]');
  await card.getByRole("button").first().click();
  return { tenant, card, picker: page.getByRole("dialog", { name: /cover/i }) };
}
const cover = async (page: Page, tenant: string) => (await (await page.request.get(`/api/workspaces/${tenant}/profile`)).json()).settings?.cover?.value as string | undefined;

test("the stored picture holds none of the camera's notes", async ({ page }) => {
  test.setTimeout(240_000);
  const { tenant, picker } = await setup(page);
  const photo = await photoWithPlace(page);
  expect(photo.includes(note)).toBe(true);
  await picker.locator('input[type="file"]').setInputFiles({ name: "hall.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect.poll(() => cover(page, tenant), { timeout: 60_000 }).toBeTruthy();
  const download = await (await page.request.get(`/api/workspaces/${tenant}/files/${await cover(page, tenant)}/download`)).json();
  const stored = await (await page.request.get(download.url)).body();
  expect(stored.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(stored.includes(note)).toBe(false);
  expect(stored.includes("Exif")).toBe(false);
});

test("a very large-pixel photo of 10 MB or less still becomes the cover", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Large Church", audience: "church" } })).json()).tenantId as string;
  const id = crypto.randomUUID(), api = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 3 * 86_400_000;
  expect((await page.request.put(api, { headers, data: { version: 0, title: "Harvest day", description: "", timeZone: "UTC", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString(), capacity: null, reminderMinutes: null, joinUrl: null } })).ok()).toBe(true);
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/events/${id}`);
  await expect(async () => {
    if (!(await page.getByTestId("cover-zone").isVisible())) await page.locator("[data-event-cover]").click({ timeout: 2_000 });
    await expect(page.getByTestId("cover-zone")).toBeVisible({ timeout: 2_000 });
  }).toPass();
  // 108 million pixels in a small file: one flat colour.
  const buffer = await sharp({ create: { width: 12_000, height: 9_000, channels: 3, background: "#6c8a7b" }, limitInputPixels: false }).jpeg().toBuffer();
  expect(buffer.length).toBeLessThan(10 * 1024 * 1024);
  await page.getByTestId("cover-input").setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer });
  await expect(page.getByText("Cover updated.")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("cover-error")).toHaveCount(0);
});

test("a phone's photo with no type or extension, over 10 MB, becomes the cover: made smaller and without its place", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Phone Church", audience: "church" } })).json()).tenantId as string;
  const id = crypto.randomUUID(), api = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 3 * 86_400_000;
  expect((await page.request.put(api, { headers, data: { version: 0, title: "Harvest day", description: "", timeZone: "UTC", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString(), capacity: null, reminderMinutes: null, joinUrl: null } })).ok()).toBe(true);
  // A signed upload from the browser must not carry the sign-in helper's forwarded-for header (CORS preflight).
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/events/${id}`);
  await expect(async () => {
    if (!(await page.getByTestId("cover-zone").isVisible())) await page.locator("[data-event-cover]").click({ timeout: 2_000 });
    await expect(page.getByTestId("cover-zone")).toBeVisible({ timeout: 2_000 });
  }).toPass();
  // Made inside the page: a file handed over by the test tool always has a type. Bytes after a JPEG's end are ignored, so they make it heavy.
  await page.getByTestId("cover-input").evaluate((element: HTMLInputElement, photo) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(photo), new Uint8Array(11 * 1024 * 1024)], "1000012345", { type: "" }));
    element.files = transfer.files;
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }, [...await photoWithPlace(page)]);
  await expect(page.getByText("Cover updated.")).toBeVisible({ timeout: 60_000 });
  const stored = await (await page.request.get((await (await page.request.get(`${api}/cover`)).json()).url)).body();
  expect(stored.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(stored.length).toBeLessThan(1024 * 1024);
  expect(stored.includes(note)).toBe(false);
});

test("closing the picker while a picture uploads chooses nothing", async ({ page }) => {
  test.setTimeout(240_000);
  const { tenant, picker } = await setup(page);
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  // The server's check of the upload is held until the picker is closed.
  await page.route("**/api/workspaces/*/files/*/confirm", async (route) => { await held; await route.continue(); });
  const confirming = page.waitForRequest((request) => request.url().endsWith("/confirm"));
  await picker.locator('input[type="file"]').setInputFiles({ name: "late.jpg", mimeType: "image/jpeg", buffer: await photoWithPlace(page) });
  await confirming;
  await page.keyboard.press("Escape");
  const answered = page.waitForResponse((response) => response.url().endsWith("/confirm"));
  release();
  await answered;
  await page.waitForTimeout(2000);
  expect(await cover(page, tenant)).toBeUndefined();
});

test("Files keeps the original byte for byte; choosing it for a public place stores a clean copy", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Original Church", audience: "church" } })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  await page.setViewportSize({ width: 1280, height: 900 });
  const photo = await photoWithPlace(page);
  await page.goto(`/workspaces/${tenant}/files`);
  await page.getByRole("button", { name: "Upload", exact: false }).first().click();
  await page.getByLabel("Choose file").setInputFiles({ name: "original.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.getByRole("dialog").getByRole("button", { name: /Upload/ }).last().click();
  await expect(page.getByRole("status").filter({ hasText: "File uploaded and ready." })).toBeVisible({ timeout: 60_000 });
  const stored = async (id: string) => (await page.request.get((await (await page.request.get(`/api/workspaces/${tenant}/files/${id}/download`)).json()).url)).body();
  const rows = async () => (await (await page.request.get(`/api/workspaces/${tenant}/files`)).json()) as { id: string; name: string }[];
  const original = (await rows()).find((file) => file.name === "original.jpg")!;
  expect((await stored(original.id)).equals(photo)).toBe(true);

  await page.goto(`/workspaces/${tenant}/home?settings=ministry/church`);
  const card = page.getByRole("dialog", { name: "Settings", exact: true }).locator('[data-settings-content] [data-church-picture="cover"]');
  await card.getByRole("button").first().click();
  await page.getByRole("dialog", { name: /cover/i }).getByRole("button", { name: "original.jpg" }).click();
  await expect.poll(() => cover(page, tenant), { timeout: 60_000 }).toBeTruthy();
  const chosen = (await cover(page, tenant))!;
  expect(chosen).not.toBe(original.id);
  expect((await stored(chosen)).includes(note)).toBe(false);
  expect((await stored(original.id)).equals(photo)).toBe(true);
});
