import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// U03, the last small job. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const headers = { origin };
const ministry = async (page: Page) => (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

test("the empty QR and Responses screens have one main button each", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page, `empty-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), base = `/workspaces/${tenant}/connect`;
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${base}/links`);
    await expect(page.getByText("No links yet").filter({ visible: true })).toHaveCount(1, { timeout: 90_000 });
    await expect(page.getByRole("button", { name: "New link" }).filter({ visible: true })).toHaveCount(1);
    await page.goto(`${base}/responses`);
    const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
    await expect(empty).toContainText("No responses yet");
    await expect(empty.getByRole("link", { name: "QR codes and links" })).toHaveAttribute("href", `${base}/links`);
  }
});


test("a QR code's guest page says whose it is, with a link to the ministry's public page when it has one", async ({ page, browser }) => {
  test.setTimeout(400_000);
  await signIn(page, `guest-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}`;
  await page.goto(`/workspaces/${tenant}/connect/links`);
  const campaign = (await (await page.request.post(`${api}/campaigns`, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { name: "Synthetic night", type: "custom_project" } })).json()) as { id: string };
  const links = `${api}/campaigns/${campaign.id}/connect/links`;
  const link = (await (await page.request.post(links, { headers, data: { label: "Door", publicTitle: "Welcome night", locale: "en", formVersionId: null } })).json()) as { id: string; publicCode: string };
  const published = await page.request.post(`${links}/${link.id}/actions`, { headers, data: { action: "publish" } });
  expect(published.ok(), await published.text()).toBe(true);
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } }), visitor = await guest.newPage();
  await visitor.goto(`/c/${link.publicCode}`);
  await expect(visitor.locator("div[data-ministry-host]")).toHaveText("GGrace Community Church", { timeout: 90_000 });
  await guest.close();
});

test("a form's own cover and logo are uploaded in Settings and shown to visitors", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, `form-pictures-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}/crm/forms`;
  const { id } = (await (await page.request.post(api, { headers, data: { template: "visitor", destination: { type: "people" } } })).json()) as { id: string };
  await page.goto(`/workspaces/${tenant}/crm/forms/${id}`);
  await page.getByRole("tab", { name: "Settings" }).filter({ visible: true }).first().click();
  const pictures = page.locator("[data-form-pictures]");
  await expect(pictures).toBeVisible({ timeout: 90_000 });
  const png = Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 1200, 600);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64");
  for (const shape of ["cover", "circle"]) {
    const slot = pictures.locator(`[data-image-slot="${shape}"]`);
    await slot.locator('input[type="file"]').setInputFiles({ name: "picture.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Use picture" }).click();
    await expect(slot).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  }
  const read = async () => ((await (await page.request.get(`${api}/${id}`)).json()) as { definition: { revision: number; logoFileId?: string; coverFileId?: string } }).definition;
  await expect.poll(async () => { const d = await read(); return Boolean(d.logoFileId && d.coverFileId); }).toBe(true);
  const slug = `own-${Date.now().toString(36)}`;
  expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "publish", slug, revision: (await read()).revision } })).ok()).toBe(true);
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } }), visitor = await guest.newPage();
  await visitor.goto(`/f/${slug}`);
  const cover = visitor.locator("[data-visitor-cover] img");
  await expect(cover).toHaveAttribute("src", `/api/f/${slug}?picture=cover`, { timeout: 90_000 });
  await expect.poll(() => cover.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const logo = visitor.locator(`img[src="/api/f/${slug}?picture=logo"]`).first();
  await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await visitor.screenshot({ path: "/tmp/pw-mn-shots/own-form.png" });
  await guest.close();
});
