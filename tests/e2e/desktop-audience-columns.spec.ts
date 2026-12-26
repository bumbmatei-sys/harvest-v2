import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The Audience and one of its lists on a 1440px computer show every column they start with. Synthetic data.
const expect = baseExpect.configure({ timeout: 30_000 });

test("no audience column is left out at 1440", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, `columns-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Ana Pop", email: "ana@example.invalid" } })).ok()).toBe(true);
  const list = await (await page.request.post(`/api/workspaces/${tenant}/newsletter/audience/lists`, { headers: { origin }, data: { name: "Weekly" } })).json() as { id: string };
  for (const path of ["", "/never", `/list/${list.id}`]) {
    await page.goto(`/workspaces/${tenant}/newsletter/audience${path}`);
    await expect(page.locator("[data-list-card]")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/at this width/)).toHaveCount(0);
  }
});
