import type { Locator, Page } from "@playwright/test";

/**
 * Opens the personal app's "Your account" sheet from the phone header and returns the dialog: the avatar button on the right.
 */
export async function openAccountMenu(page: Page): Promise<Locator> {
  const header = page.locator("[data-free-phone-header]"), opener = header.getByRole("button", { name: "Your account", exact: true }).first();
  await opener.waitFor();
  // Wait until it is hydrated, so the click opens the sheet instead of being lost before React attaches.
  await page.waitForFunction(() => { const found = document.querySelector("[data-free-phone-header] [data-free-account], [data-free-phone-header] [data-phone-account]"); return !!found && Object.keys(found).some((key) => key.startsWith("__reactProps")); });
  await opener.click();
  const menu = page.getByRole("dialog", { name: "Your account" });
  await menu.waitFor();
  return menu;
}
