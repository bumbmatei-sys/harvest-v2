import { expect, test } from "./helpers/test";

// helpers/test.ts: a page reached without goto or reload (a redirect, a move inside the app) is waited for too.
test("waitForURL returns once the streamed pieces are in place", async ({ page }) => {
  await page.goto("/sign-in");
  await page.evaluate(() => {
    const piece = Object.assign(document.createElement("div"), { id: "S:test", hidden: true });
    document.body.append(piece);
    setTimeout(() => piece.remove(), 1_000);
  });
  await page.waitForURL((url) => url.pathname === "/sign-in");
  expect(await page.locator('[id="S:test"]').count()).toBe(0);
});
