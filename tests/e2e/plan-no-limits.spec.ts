import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Plan and usage of a ministry with no limits: one line instead of meters. Synthetic data only; screenshots go to PLAN_SHOTS and are never committed.
const dir = process.env.PLAN_SHOTS ?? "test-results/plan-no-limits";

test("a ministry with no limits says so instead of showing meters", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const made = await page.request.post("/api/workspaces", { data: { name: "Grace Church", audience: "church" }, headers: { origin } });
  const tenant = (await made.json() as { tenantId: string }).tenantId;
  const admin = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
  await admin.connect();
  try { await admin.query("insert into ministry_plans (tenant_id, plan, staff_override) values ($1, 'free', 'all_features')", [tenant]); }
  finally { await admin.end(); }
  await mkdir(dir, { recursive: true });
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/workspaces/${tenant}/home?settings=plan`);
    const panel = page.locator("[data-plan-panel]");
    await expect(panel.locator("[data-plan-no-limits]")).toHaveText("No limits", { timeout: 120_000 });
    await expect(panel.locator("[data-plan-meter]")).toHaveCount(0);
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      expect.soft((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => v.id), `${width} ${mode}`).toEqual([]);
      await page.screenshot({ path: `${dir}/no-limits-${width}-${mode}.png` });
    }
  }
});
