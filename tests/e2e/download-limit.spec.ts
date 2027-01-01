import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The download buttons and the hourly limit (src/lib/download.ts). The limit's answer is stood in for here; its counting is tested in
// tests/integration/export-limit.test.ts.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const expect = check.configure({ timeout: 30_000 });

test("a refused download says when to try again, and an allowed one starts once", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  let refused = true, asked = 0;
  await page.route("**/api/account/export-allowance", async (route) => {
    asked += 1;
    // Long enough for a second tap to arrive while the first is still being asked about.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return refused ? route.fulfill({ status: 429, headers: { "Retry-After": "120" }, json: {} }) : route.fulfill({ status: 204 });
  });
  const started: string[] = [];
  page.on("download", (download) => started.push(download.url()));

  // A menu item: the menu stays while the limit is asked, then closes.
  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  await expect(page.locator("[data-hydrated=true]").first()).toBeVisible({ timeout: 120_000 });
  const more = page.locator("[data-ledger-more]"), item = page.locator("[data-ledger-export]");
  await more.click();
  await item.click();
  await expect(item).toHaveAttribute("aria-busy", "true");
  await expect(page.getByText("Try again in 2 minutes.")).toBeVisible();
  await expect(item).toHaveCount(0);
  expect(started).toEqual([]);
  await expect(page).toHaveURL(/giving\/ledger$/);

  refused = false;
  asked = 0;
  await more.click();
  await item.click();
  await item.click();
  await expect.poll(() => started.length).toBe(1);
  await expect(item).toHaveCount(0);
  expect(asked).toBe(1);
  expect(started[0]).toContain(`/api/workspaces/${tenant}/giving/ledger/export`);

  // A settings row (no link on screen) asks the same way.
  await page.goto(`/workspaces/${tenant}/crm/people?settings=data`);
  await expect(page.locator("[data-hydrated=true]").first()).toBeVisible();
  await page.getByRole("button", { name: /^Export people/ }).click();
  await expect.poll(() => started.length).toBe(2);
  expect(started[1]).toContain(`/api/workspaces/${tenant}/crm/export?entity=person`);

  // Gifts on a phone: the "…" sheet, where a page link would have put the refusal's raw answer on the whole screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/giving/gifts`);
  await expect(page.locator("[data-gifts-screen]")).toBeVisible();
  const files: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/giving/gifts/export")) files.push(request.url()); });
  const pick = async () => {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("button", { name: "Export gifts" }).click();
  };
  refused = true;
  await pick();
  await expect(page.getByText("Try again in 2 minutes.").last()).toBeVisible();
  await expect(page).toHaveURL(/giving\/gifts$/);
  expect(files).toEqual([]);
  refused = false;
  await pick();
  await expect.poll(() => started.length).toBe(3);
  expect(started[2]).toContain(`/api/workspaces/${tenant}/giving/gifts/export`);
  // One tap, one request: a page link asked twice.
  await page.waitForTimeout(1_000);
  expect(files.length).toBeLessThanOrEqual(1);
});
