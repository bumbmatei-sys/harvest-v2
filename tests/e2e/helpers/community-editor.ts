import { expect, type Page } from "@playwright/test";

/** The community editor is one screen: each row opens its drawer, and what is typed there is saved when the drawer closes. */
export type EditorPart = "about" | "join" | "before" | "channels" | "members" | "live" | "products" | "welcome" | "safety";
export const editorDrawer = (page: Page) => page.locator("[data-editor-drawer]");
export async function openPart(page: Page, part: EditorPart) {
  const wanted = page.locator(`[data-editor-drawer=${part}]`);
  // After a reload the address brings the open drawer back a moment after the page, over the rows.
  await expect(async () => {
    if (await wanted.count()) return;
    if (await editorDrawer(page).count()) await closePart(page);
    await page.locator(`[data-editor-row=${part}]`).click({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(wanted).toBeVisible();
}
export async function closePart(page: Page) {
  await page.locator("[data-editor-drawer] [data-sheet-dismiss]").click();
  await expect(editorDrawer(page)).toHaveCount(0);
}
/** Closes the drawer if one is open and waits for what was changed to be stored. */
export async function editorSaved(page: Page) {
  if (await editorDrawer(page).count()) await closePart(page);
  // A draft stores itself; a published community waits for Save changes.
  const save = page.locator("[data-save-changes]");
  if (await save.isVisible()) await save.click();
  await expect(page.locator("[data-community-editor]").getByText(/, saved$/)).toBeVisible({ timeout: 30_000 });
}
