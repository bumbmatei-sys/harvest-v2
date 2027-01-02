import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A long Docs list draws its first screens, the rest as the end comes near, and Back returns to the same place. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const [width, rows] of [[390, "[data-docs-unified-rows] [data-doc-row]"], [1440, "[data-docs-content] tbody tr"]] as const) test(`a long list of docs, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (let i = 1; i <= 80; i++) expect((await page.request.post(`/api/workspaces/${tenant}/docs`, { headers, data: { title: `Notes ${String(i).padStart(2, "0")}`, folderId: null } })).status()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/docs?sort=title`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const drawn = page.locator(rows);
  await expect(drawn.first()).toBeVisible();
  expect(await drawn.count()).toBeLessThan(80);
  const deep = page.getByRole("link", { name: /Notes 72/ });
  await expect(async () => { await drawn.last().scrollIntoViewIfNeeded(); await expect(deep).toBeVisible({ timeout: 500 }); }).toPass({ timeout: 30_000 });
  await deep.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const before = (await deep.boundingBox())!.y;
  await deep.click();
  await expect(page).not.toHaveURL(/docs\?sort/);
  await page.goBack();
  await expect(deep).toBeVisible();
  await expect.poll(async () => Math.abs((await deep.boundingBox())!.y - before)).toBeLessThan(40);
});
