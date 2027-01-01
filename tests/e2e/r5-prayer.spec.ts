import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// Personal prayer UI was removed for launch: /account/prayer redirects to /account/communities while the API stays available.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("Prayer: /account/prayer redirects to /account/communities and API stays available", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/account/prayer");
  await expect(page).toHaveURL(/\/account\/communities$/);
  expect((await page.request.get("/api/account/prayers")).ok()).toBe(true);
});
