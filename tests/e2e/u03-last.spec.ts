import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// U03, the last small job. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const headers = { origin };
const ministry = async (page: Page) => (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

test("the empty QR and Responses screens have one main button each", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page, `empty-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), base = `/workspaces/${tenant}/connect`;
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${base}/links`);
    await expect(page.getByText("No links yet").filter({ visible: true })).toHaveCount(1, { timeout: 90_000 });
    await expect(page.getByRole("button", { name: "New link" }).filter({ visible: true })).toHaveCount(1);
    await page.goto(`${base}/responses`);
    const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
    await expect(empty).toContainText("No responses yet");
    await expect(empty.getByRole("link", { name: "QR codes and links" })).toHaveAttribute("href", `${base}/links`);
  }
});

