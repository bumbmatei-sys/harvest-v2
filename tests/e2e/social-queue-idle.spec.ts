import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The Social planner's Queue asked for its data without stopping (its range was built from the clock on every render). Idle, it asks for nothing.
test("Social Queue and Calendar stop asking for posts once they are drawn", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  let requests = 0, last = 0;
  page.on("request", (request) => { if (request.url().includes("/api/") && request.url().includes("/social/planner?")) { requests += 1; last = Date.now(); } });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const view of ["queue", "calendar"]) {
      requests = 0;
      await page.goto(`/workspaces/${tenant}/social/planner?view=${view}`);
      await expect.poll(() => requests, { timeout: 60_000, message: `${view} ${width} loads` }).toBeGreaterThan(0);
      // The first round may still be running on a slow server; a screen that keeps asking never has this quiet spell.
      await expect.poll(() => Date.now() - last, { timeout: 60_000, message: `${view} ${width}: settles` }).toBeGreaterThan(3_000);
      requests = 0;
      await page.waitForTimeout(4_000);
      expect(requests, `${view} ${width}: requests while idle`).toBe(0);
    }
  }
});
