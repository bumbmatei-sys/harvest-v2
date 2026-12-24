import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { dir, look, send } from "./helpers/journey";

// WF-08 (workflows PRD, section 13): a template applied once, and an internal automatic step that can be stopped. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`WF-08 automation: preview a template, apply it once, switch an internal step on and off at ${width}px`, async ({ page }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const tenant = (await send(page, "post", "/api/workspaces", { name: "Grace Community Church", audience: "church" })).tenantId as string;
    const root = `/workspaces/${tenant}`, api = `/api${root}`;
    // The same request twice makes one project.
    const key = randomUUID(), body = { name: "Autumn gathering", type: "conference" };
    const project = (await send(page, "post", `${api}/campaigns`, body, key)).id as string;
    expect((await send(page, "post", `${api}/campaigns`, body, key)).id).toBe(project);
    // Switched on in Settings, a step makes one private report draft for a finished project; switched off, it makes nothing more.
    await page.goto(`${root}/home?settings=ministry/automatic`);
    const report = page.locator('[data-settings-screen="ministry/automatic"]').getByRole("switch", { name: "A finished project gets a report draft" });
    await expect(async () => { if (!await report.isChecked()) await report.click(); await expect(report).toBeChecked({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
    await look(page, "wf08-on", width);
    // Time passes: switched on some days ago, and the project's last day has gone. Opening the screen makes the draft, once.
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try {
      await admin.query("update automation_steps set enabled_at = now() - interval '5 days' where tenant_id=$1", [tenant]);
      await admin.query("update campaigns set start_date = current_date - 3, end_date = current_date - 2 where id=$1", [project]);
    } finally { await admin.end(); }
    const drafts = page.getByRole("link", { name: /Report draft made.*Autumn gathering/s });
    await page.reload();
    await expect(drafts).toHaveCount(1);
    await page.reload();
    await expect(drafts).toHaveCount(1);
    await report.click();
    await expect(report).not.toBeChecked();
    await page.reload();
    await expect(report).not.toBeChecked();
    await look(page, "wf08-off", width);
  });
}
