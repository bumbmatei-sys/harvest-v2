import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Free plan (0419): the owner's notice says the day as people read it, and following it opens the plan.
test("the Free plan notice opens the plan", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const response = await page.request.post("/api/workspaces", { data: { name: "Grace Church", audience: "church" }, headers: { origin } });
  expect(response.status()).toBeLessThan(300);
  const tenant = (await response.json() as { tenantId: string }).tenantId;
  const admin = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
  await admin.connect();
  try {
    await admin.query(`insert into ministry_intake_notices(id,tenant_id,recipient_user_id,kind,ends_at)
      select $1,$2,user_id,'started','2027-01-25T12:00:00Z' from workspace_members where tenant_id=$2 and role_id='owner'`, [randomUUID(), tenant]);
  } finally { await admin.end(); }
  await page.goto(`/workspaces/${tenant}/home`);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByRole("link", { name: /Public forms stay open until Jan 25/ }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/home\\?settings=plan`));
  await expect(page.getByRole("dialog").getByText(/plan/i).first()).toBeVisible();
  await expect(page.getByText("Page not found")).toHaveCount(0);
});
