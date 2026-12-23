import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Back (the browser's button and Android's) closes what is open before it leaves the page. Synthetic records only.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const [width, height] of [[390, 844], [1280, 900]] as const) {
  test(`Back closes a drawer or dialog first, then leaves (${width})`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await signIn(page, `back-${width}-${randomUUID()}@example.invalid`);
    const post = async (url: string, data: unknown, headers: Record<string, string> = {}) => {
      const response = await page.request.post(url, { headers: { origin, ...headers }, data });
      expect(response.ok(), url).toBe(true);
      return response.json() as Promise<{ id: string; tenantId: string }>;
    };
    const tenant = (await post("/api/workspaces", { name: "Synthetic Back Church", audience: "church" })).tenantId;
    const root = `/workspaces/${tenant}`;
    const project = (await post(`/api/workspaces/${tenant}/campaigns`, { name: "Spring outreach", type: "conference" }, { "Idempotency-Key": randomUUID() })).id;

    await page.goto(`${root}/campaigns`);
    await page.goto(`${root}/campaigns/${project}`);
    const open = page.locator("[data-project-options]"), sheet = page.locator("[data-project-sheet]");
    await open.click();
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${project}$`));
    // Closed from the screen, one Back still leaves.
    await open.click();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/campaigns$/);
    // A link inside a sheet still arrives.
    await page.goto(`${root}/campaigns/${project}`);
    await open.click();
    await sheet.getByRole("link", { name: /Back to projects/ }).click();
    await expect(page).toHaveURL(/\/campaigns$/);
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/campaigns$/);
  });
}

test("a list comes back as it was left, and the old Appearance address opens Settings", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, `return-${randomUUID()}@example.invalid`);
  const post = async (url: string, data: unknown) => {
    const response = await page.request.post(url, { headers: { origin }, data });
    expect(response.ok(), url).toBe(true);
    return response.json() as Promise<{ id: string; tenantId: string }>;
  };
  const tenant = (await post("/api/workspaces", { name: "Synthetic Return Church", audience: "church" })).tenantId;
  const root = `/workspaces/${tenant}`;
  const person = (await post(`/api/workspaces/${tenant}/contacts`, { name: "Synthetic helper" })).id;

  // A search typed on a list is still there after going elsewhere and coming back.
  await page.goto(`${root}/connect/links`);
  const search = page.getByRole("searchbox").first();
  await search.fill("winter");
  await page.goto(`${root}/home`);
  await page.goto(`${root}/connect/links`);
  await expect(search).toHaveValue("winter");

  // "All people" returns to the filtered list, not the bare one.
  await page.goto(`${root}/crm/people?q=synthetic`);
  await expect(page.getByRole("link", { name: "Synthetic helper" }).first()).toBeVisible();
  await page.goto(`${root}/crm/people/${person}`);
  await expect(page.getByRole("link", { name: "All people" })).toHaveAttribute("href", `${root}/crm/people?q=synthetic`);

  await page.goto(`${root}/appearance`);
  await expect(page).toHaveURL(/settings=appearance/);
  await expect(page.getByRole("dialog")).toBeVisible();
});
