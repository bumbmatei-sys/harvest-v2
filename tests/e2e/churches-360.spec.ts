import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// The narrowest phone: the one chip row, "Use my location" last, fits without cutting it at the edge.
test("at 360 the location button in the Churches chip row is wholly on screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto("/account/churches");
  const locate = page.getByRole("button", { name: "Use my location" }).filter({ visible: true }).first();
  await expect(locate).toBeVisible();
  await expect.poll(async () => { const box = await locate.boundingBox(); return box ? box.x + box.width : 999; }).toBeLessThanOrEqual(360);
});
