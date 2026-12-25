import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The Audience's sub-lists on a phone are the same list screen as People: the phone header with search, the bottom bar, the chosen chip in view. Synthetic data.
const expect = baseExpect.configure({ timeout: 30_000 });
const shots = process.env.AUDIENCE_SHOTS;

test("each audience list on a phone is a list screen with its chip in view", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `audience-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Ana Pop", email: "ana@example.invalid" } })).ok()).toBe(true);
  for (const [lens, chip] of [["subscribed", "Subscribed"], ["not_on_list", "Not on a list"], ["unsubscribed", "Unsubscribed"], ["never", "No consent yet"], ["suppressed", "Bounced or suppressed"]] as const) {
    await page.goto(`/workspaces/${tenant}/newsletter/audience/${lens}`);
    await expect(page.locator('[data-phone-shell="list"]')).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search people" })).toBeVisible();
    const chosen = page.locator('[data-audience-chips] [aria-current="page"]').filter({ hasText: chip });
    await expect(chosen).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // No square text buttons; saving a group is offered only with a filter on.
    await expect(page.getByRole("button", { name: "New list", exact: true }).filter({ visible: true })).toHaveAttribute("data-round", "");
    await expect(page.getByRole("button", { name: "Save as group" }).filter({ visible: true })).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/${lens}.png` });
  }
  // The search follows the typing, without Enter.
  await page.goto(`/workspaces/${tenant}/newsletter/audience`);
  await page.getByRole("searchbox", { name: "Search people" }).pressSequentially("zzz", { delay: 60 });
  await expect(page).toHaveURL(/q=zzz/);
  await expect(page.getByText("Ana Pop")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save as group" }).filter({ visible: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search people" }).fill("Ana");
  await expect(page.getByText("Ana Pop").filter({ visible: true })).toBeVisible();
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await page.getByRole("searchbox", { name: "Search people" }).pressSequentially("zzz", { delay: 60 });
  await expect(page).toHaveURL(/q=zzz/);
});
