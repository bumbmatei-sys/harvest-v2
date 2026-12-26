import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A window opened by state (no Trigger of its own) gives the focus back to what opened it, not to the top of the page. Synthetic data only.
test("Escape returns focus to what opened the window, on a computer and on a phone", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const [width, names] of [[1440, [/^Notifications/]], [390, [/^Notifications/, "Account menu", "Create"]]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/workspaces/${tenant}/home`, { timeout: 180_000 });
    for (const name of names) {
      const opener = page.getByRole("button", { name }).locator("visible=true").first();
      const window = page.locator("[role=dialog]:visible, [role=menu]:visible");
      await expect(async () => { await opener.focus(); await page.keyboard.press("Enter"); await expect(window.first()).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
      await page.keyboard.press("Escape");
      await expect(window).toHaveCount(0);
      await expect(opener, `${width} ${String(name)}`).toBeFocused();
    }
  }
  await page.goto(`/workspaces/${tenant}/events`);
  await expect(page).toHaveTitle("Events · Harvest");
});
