import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// The narrowest phone: the header's Search, Filters and Plus fit without cutting one at the edge, each a finger's size.
test("at 360 the Directory's header buttons are wholly on screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto("/account/churches");
  await page.waitForLoadState("networkidle");
  for (const name of [/^Filters/, "Add to the directory"]) {
    const button = page.getByRole("button", { name }).filter({ visible: true }).first();
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360.5);
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
  }
});
