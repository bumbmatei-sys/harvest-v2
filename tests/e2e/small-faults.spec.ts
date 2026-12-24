import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Small faults found on the walks, one test each.

test("a tap on Edit details right after closing Settings still opens it", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Tap Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio?step=details`);
  const edit = page.getByRole("link", { name: "Edit details" }), settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await edit.click();
  await expect(settings).toBeVisible();
  // Closing walks the browser's history back, which lands a moment later. The tap is made in exactly that moment.
  await page.evaluate(() => {
    const go = window.history.go.bind(window.history);
    window.history.go = (delta?: number) => {
      window.history.go = go;
      go(delta);
      [...document.querySelectorAll<HTMLAnchorElement>("[data-ministry-details] a")].find((link) => link.textContent?.includes("Edit details"))!.click();
    };
  });
  await settings.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  await expect(settings).toBeVisible();
  // It stays open: the history that was still on its way does not take it away again.
  await page.waitForTimeout(1000);
  await expect(settings).toBeVisible();
});
