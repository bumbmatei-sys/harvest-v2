import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Organizations switched off, opened by its own address on a phone: the list layout and the bottom bar, as when it is on.
test.use({ actionTimeout: 60_000, reducedMotion: "reduce", viewport: { width: 390, height: 700 } });

test("Organizations opened directly while switched off keeps the phone layout and the bottom bar", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.patch(`/api/workspaces/${tenant}/people-features`, { headers: { origin }, data: { organizations: false } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/companies`);
  await expect(page.locator('[data-phone-shell="list"]').first()).toBeVisible({ timeout: 120_000 });
  for (const width of [360, 390, 430]) for (const colorScheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ colorScheme });
    await page.evaluate((mode) => { localStorage.setItem("harvest-color-mode", mode); document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, colorScheme);
    await expect(page.locator("[data-phone-dock]"), `${width}`).toBeVisible();
    await page.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/organizations-off-${width}-${colorScheme}.png`, animations: "disabled" });
  }
});
