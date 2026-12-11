import type { Locator, Page } from "@playwright/test";

/**
 * Opens the free (personal) app's full-screen account menu from the phone header's profile button (Harvest Mobile M10) and returns the dialog. On
 * phones the welcome page's actions (profile, response preferences, sign out) live there; desktop keeps them on the welcome page.
 */
export async function openAccountMenu(page: Page): Promise<Locator> {
  // Wait until the button is hydrated, so the click opens the menu instead of being lost before React attaches.
  await page.waitForFunction(() => { const button = document.querySelector("[data-free-account]"); return !!button && Object.keys(button).some((key) => key.startsWith("__reactProps")); });
  await page.locator("[data-free-phone-header]").getByRole("button", { name: "Your account", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Your account" });
  await menu.waitFor();
  return menu;
}
