import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A PDF product on a phone in the shared builder: cover, files, text, publish. Pictures, never committed.
test("phone: a PDF product is made and published in one screen", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `product-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const created = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "download", title: "Family prayer guide", slug: `guide-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", fileIds: [] } });
  expect(created.ok(), await created.text()).toBe(true);
  const id = (await created.json()).id as string;
  await page.goto(`/workspaces/${tenant}/products/${id}`);
  const screen = page.locator("[data-builder-screen]");
  await expect(screen).toBeVisible();
  const shot = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      await page.screenshot({ path: `audit-shots/product/${name}-390-${scheme}.png`, animations: "disabled" });
    }
  };
  await shot("empty");
  // A cover, from the picture itself.
  const cover = await sharp({ create: { width: 1200, height: 675, channels: 3, background: "#6c8a7b" } }).jpeg().toBuffer();
  await screen.locator('[data-builder-header] input[type="file"]').setInputFiles({ name: "cover.jpg", mimeType: "image/jpeg", buffer: cover });
  // The crop step opens once the file's bytes have been read, so it is waited for (isVisible does not wait), and the cover is stored before going on.
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(screen.locator("[data-builder-header] [data-image-slot]")).toHaveAttribute("data-filled", "true", { timeout: 60_000 });
  // A file, added where it will show.
  await page.locator("[data-builder-add]").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-builder-tile="upload"]').click();
  await (await chooser).setFiles({ name: "Prayer guide.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
  await expect(screen.locator("[data-builder-block]")).toHaveCount(1);
  await expect(screen.getByText("Saved", { exact: true })).toBeVisible();
  await shot("filled");
  await page.reload();
  await expect(screen.locator("[data-builder-block]")).toContainText("Prayer guide.pdf");
  await page.locator("[data-builder-publish]").click();
  await shot("publish");
  await page.locator("[data-builder-confirm]").click();
  await expect(screen.getByText("Published", { exact: true }).first()).toBeVisible();
});
