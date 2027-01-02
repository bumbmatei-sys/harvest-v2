import { expect, type Page } from "./test";

/** The link in bio editor: one builder on every screen (rows and drawers; on a computer beside the live preview). */
export const bioDrawer = (page: Page) => page.locator("[data-builder-drawer]");
export const bioPublishDrawer = (page: Page) => page.locator("[data-builder-publish-drawer]");

export async function closeBioDrawer(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-builder-drawer], [data-builder-panel], [data-builder-publish-drawer]")).toHaveCount(0);
}

/** Opens one of the parts under the blocks: "profile", "design", "details" or "numbers". */
export async function openBioSection(page: Page, id: string) {
  await page.locator(`[data-builder-section="${id}"]`).click();
  return page.locator(`[data-builder-panel="${id}"]`);
}

/** The cover or the photo, through the shared upload area and its framing step. */
export async function setBioPicture(page: Page, slot: "cover" | "circle", buffer: Buffer) {
  const area = page.locator(`[data-image-slot="${slot}"]`);
  await area.locator('input[type="file"]').setInputFiles({ name: `${slot}.png`, mimeType: "image/png", buffer });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(area).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
}

export async function setShortBio(page: Page, text: string) {
  const profile = await openBioSection(page, "profile");
  await profile.getByLabel("Short bio (one line)").fill(text);
  await closeBioDrawer(page);
}

/** Adds a block of one kind and returns its drawer, which opens by itself. */
export async function addBioBlock(page: Page, type: string) {
  await page.locator("[data-builder-add]").click();
  await page.locator(`[data-builder-tile="${type}"]`).click();
  return bioDrawer(page);
}

/** Opens the fields of the block of one kind (the only one, or the first). */
export async function openBioBlock(page: Page, name: string | RegExp) {
  await page.locator("[data-builder-block]").filter({ hasText: name }).first().locator("[data-builder-open]").click();
  return bioDrawer(page);
}

/** Everything typed has reached the server. */
export const bioSaved = (page: Page) => expect(page.locator("[data-bio-saved]")).toHaveText("Saved", { timeout: 30_000 });

/** Publishes (or publishes the changes) through the computer's Publish button and the drawer with the address and the checks. */
export async function publishBioPage(page: Page, handle?: string) {
  await bioSaved(page);
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).first().click();
  const drawer = bioPublishDrawer(page);
  if (handle) { await drawer.getByLabel("Address name").fill(handle); await expect(drawer.getByText("Available.")).toBeVisible(); }
  await drawer.locator("[data-builder-confirm]").click();
  await expect(drawer.locator("[data-builder-live]")).toBeVisible({ timeout: 90_000 });
  await closeBioDrawer(page);
}
