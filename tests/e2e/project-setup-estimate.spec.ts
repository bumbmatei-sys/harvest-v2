import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The estimate and goal typed while a project was set up show on its Budget screen until real lines replace them (founder decision 8). Synthetic data.
const folder = process.env.SHOTS ?? "audit-shots";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

test("a new project's budget shows the estimate and goal typed in setup", async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(folder, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const made = await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "idempotency-key": randomUUID() }, data: { name: "Harvest festival", type: "conference" } });
  expect(made.status()).toBe(201);
  const project = (await made.json()).id as string;
  // What finishing the setup leaves behind.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query("insert into campaign_drafts (tenant_id, created_by, client_key, campaign_id, budget, outreach) select tenant_id, owner_user_id, $2, id, $3, '{}'::jsonb from campaigns where id = $1",
      [project, randomUUID(), JSON.stringify({ currency: "EUR", estimatedBudgetMinor: 500000, fundraisingEnabled: true, fundraisingGoalMinor: 1000000, onlineDonations: false })]);
  } finally { await admin.end(); }

  await page.goto(`/workspaces/${tenant}/giving/ledger/budget?project=${project}`);
  await expect(page.locator("[data-setup-estimate]")).toContainText("€5,000");
  await expect(page.locator("[data-money-stat='2']")).toHaveText("€5,000");
  await expect(page.locator("[data-money-stat='3']")).toHaveText("€5,000");
  await expect(page.locator("[data-setup-goal]")).toHaveText("Fundraising goal from setup: €10,000");
  await expect(page.getByText("No budget planned yet.")).toHaveCount(0);
  for (const width of [360, 390, 430, 1280]) {
    await page.setViewportSize({ width, height: width > 600 ? 800 : 844 });
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${folder}/budget-setup-${width}-${mode}.png` });
    }
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });

  // The first real line replaces the estimate: nothing is counted twice.
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns/${project}/budget/lines`, { headers: { origin }, data: { category: "venue", plannedCents: "20000" } })).ok()).toBe(true);
  await page.reload();
  await expect(page.locator("[data-money-stat='2']")).toHaveText("€200");
  await expect(page.locator("[data-setup-estimate]")).toHaveCount(0);
  await expect(page.locator("[data-setup-goal]")).toBeVisible();
});
