import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A day is the ministry's day (lots-of-data rule): around midnight, Auckland is already on the next date and Honolulu still on the one before,
// whatever the zone of the person's own computer, on the first load and after moving between pages.
test.use({ timezoneId: "Europe/Berlin", viewport: { width: 1440, height: 900 } });

test("a ministry's pages write dates in its own zone", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Synthetic Midnight" } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    for (const [zone, at, day] of [["Pacific/Auckland", "2026-01-01T12:00:00Z", "Jan 2, 2026"], ["Pacific/Honolulu", "2026-01-01T05:00:00Z", "Dec 31, 2025"]] as const) {
      await admin.query("update workspaces set time_zone = $2 where tenant_id = $1", [tenant, zone]);
      await admin.query("update contacts set created_at = $2, updated_at = $2 where tenant_id = $1", [tenant, at]);
      await page.goto(`/workspaces/${tenant}/crm/people`);
      await expect(page.getByRole("row", { name: /Synthetic Midnight/ })).toContainText(day);
      await page.reload();
      await expect(page.getByRole("row", { name: /Synthetic Midnight/ })).toContainText(day);
    }
  } finally { await admin.end(); }
});
