import { expect, type Page } from "@playwright/test";

/**
 * A ministry tool list on the unified phone: the header shows the screen's name, and a two-line row is 56px with its divider, as the navigation
 * reference measures it (a 24px tile; the personal tools keep their own taller rows).
 */
export async function expectToolScreen(page: Page, title: string) {
  await expect(page.locator("[data-phone-destination]")).toHaveText(title);
  const row = page.locator("main [data-tool-rows] > [role=listitem]").first();
  await expect.poll(async () => Math.round((await row.boundingBox())?.height ?? 0), { message: `${title} row height` }).toBeGreaterThanOrEqual(55);
  expect(Math.round((await row.boundingBox())!.height), `${title} row height`).toBeLessThanOrEqual(56);
}
