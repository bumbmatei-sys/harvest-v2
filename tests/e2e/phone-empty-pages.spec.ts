import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A brand-new ministry on a phone: each empty tool has its drawing and one main button in the page.
const expect = base.configure({ timeout: 60_000 });
test.use({ viewport: { width: 390, height: 844 } });

test("Communities, QR codes and links, and Social offer the first step in the page", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
  for (const [path, button] of [["communities", "New community"], ["connect/links", "New link"], ["content", "Create"]] as const) {
    await page.goto(`/workspaces/${tenant}/${path}`);
    await expect(empty.locator("svg").first()).toBeVisible();
    await expect(empty.locator("[data-button]").filter({ visible: true })).toHaveCount(1);
    await expect(empty.locator("[data-button]").filter({ visible: true })).toHaveText(button);
  }
  await empty.locator("[data-button]").filter({ visible: true }).click();
  await expect(page.getByRole("dialog", { name: "Create", exact: true })).toBeVisible();
});
