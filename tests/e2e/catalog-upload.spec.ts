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
