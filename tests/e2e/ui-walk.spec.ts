import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Ministry app UI walk (23 Dec 2026): phone headers name the page, empty screens offer their button once, and a page that is not open yet says why.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("phone header names the page; drafts and requests say one thing once", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Walk Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [["giving/gifts", "Gifts"], ["giving/recurring", "Recurring gifts"], ["giving/ways-to-give", "Ways to give"], ["connect/follow-up", "Follow-up"], ["crm/people", "People"]] as const) {
    await page.goto(`${root}/${path}`);
    await expect(page.locator("[data-phone-destination]"), path).toHaveText(name);
  }
  // Requests: not open until the church is verified and listed; its owner gets the reason and the way there.
  const requests = await page.goto(`${root}/requests`);
  if (requests?.status() !== 404) {
    await expect(page.getByRole("heading", { name: "Requests open once your church is verified and listed.", level: 2 })).toBeVisible();
    await expect(page.locator("main").getByRole("link", { name: "Church profile" })).toHaveAttribute("href", `${root}/church-profile`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${root}/campaigns/drafts`);
  await expect(page.getByRole("heading", { name: "No drafts", level: 2 })).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "New project" })).toHaveCount(1);
});
