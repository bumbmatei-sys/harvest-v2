import { expect, type Locator } from "@playwright/test";

/**
 * Picks a dnd-kit sortable handle up from the keyboard: waits for its React handlers, then presses Space until dnd-kit marks it pressed
 * (`aria-pressed="true"`). It presses again only while the handle is still not picked up, so a late pick-up is never dropped by a second Space.
 */
export async function pickUp(handle: Locator) {
  await expect.poll(() => handle.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactProps")))).toBe(true);
  await expect(async () => {
    if (await handle.getAttribute("aria-pressed") !== "true") { await handle.focus(); await handle.press("Space"); }
    await expect(handle).toHaveAttribute("aria-pressed", "true", { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}
