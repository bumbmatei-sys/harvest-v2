import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// The narrowest phone: the one chip row, "Use my location" last, fits without cutting it at the edge.
test("at 360 the location button in the Churches chip row is wholly on screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto("/account/churches");
  const locate = page.getByRole("button", { name: "Use my location" }).filter({ visible: true }).first();
  await expect(locate).toBeVisible();
  // After settling, the whole circle is inside its chip row (and so inside the screen).
  await page.waitForLoadState("networkidle");
  const row = page.locator("nav", { has: locate }).filter({ visible: true }).first();
  await expect.poll(async () => { const circle = await locate.boundingBox(), edge = await row.boundingBox(); return circle && edge ? circle.x + circle.width - Math.min(edge.x + edge.width, 360) : 999; }).toBeLessThanOrEqual(0.5);
  // The shortest word still makes a chip a finger can hit.
  for (const chip of await row.locator("[data-chip]").all()) expect((await chip.boundingBox())!.width, (await chip.textContent()) ?? "").toBeGreaterThanOrEqual(43.5);
});
