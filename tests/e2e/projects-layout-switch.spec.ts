import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

test.use({ viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" });

test("between 1024 and 1279 the list and cards switch sits at the right edge of the projects toolbar", async ({ page }) => {
  await signIn(page, `switch-${randomUUID()}@example.invalid`);
  const headers = { origin, "idempotency-key": randomUUID() };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Switch Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers, data: { name: "Winter outreach", type: "conference" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/campaigns`);
  const list = page.locator("[data-campaigns-list]"), toggle = list.getByRole("radiogroup", { name: "Layout" });
  await expect(toggle).toBeVisible();
  const [outer, inner] = [await list.boundingBox(), await toggle.boundingBox()];
  expect(Math.round(inner!.x + inner!.width)).toBe(Math.round(outer!.x + outer!.width));
});
