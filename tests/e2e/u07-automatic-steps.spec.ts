import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// U07 automatic steps: off by default, on per step, history, Stop all. Synthetic records; nothing is sent. Pictures go to U07_SHOTS, never committed.
const expect = base.configure({ timeout: 30_000 });
// A reader well away from the ministry, so a row on the wrong clock shows.
const zone = "America/Los_Angeles";
const ministryZone = "Europe/Bucharest";
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", timezoneId: zone });
const dir = process.env.U07_SHOTS ?? "audit-shots";

async function shots(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
  }
}

for (const width of [390, 1440]) {
  test(`automatic steps: switch one on, see what ran, stop all at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `steps-${randomUUID()}@example.invalid`);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "idempotency-key": randomUUID() }, data: { name: "Spring outreach", type: "conference" } })).json()).id as string;
    expect((await page.request.patch(`/api/workspaces/${tenant}/time-zone`, { headers: { origin }, data: { timeZone: ministryZone } })).ok()).toBe(true);
    await page.goto(`/workspaces/${tenant}/home?settings=ministry/automatic`);
    const screen = page.locator('[data-settings-screen="ministry/automatic"]');
    const report = screen.getByRole("switch", { name: "A finished project gets a report draft" });
    await expect(report).not.toBeChecked();
    await expect(screen.getByRole("switch", { name: "A new follow-up gets a task" })).not.toBeChecked();
    await expect(screen.getByRole("switch", { name: "A confirmed gift gets a thank-you task" })).not.toBeChecked();
    await expect(screen.getByRole("switch")).toHaveCount(3);
    await expect(screen.locator("[data-settings-group]")).toHaveCount(1);
    await expect(screen.getByRole("button", { name: "Stop all" })).toHaveCount(0);
    await shots(page, "u07-steps-off", width);
    await report.click();
    await expect(report).toBeChecked();
    if (width === 390) expect(await smallTouchTargets(page, { scope: '[data-settings-screen="ministry/automatic"]', heightOnly: true })).toEqual([]);
    // Time passes: switched on some days ago, and the project's last day was yesterday.
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try {
      await admin.query("update automation_steps set enabled_at = now() - interval '5 days' where tenant_id=$1", [tenant]);
      await admin.query("update campaigns set start_date = current_date - 3, end_date = current_date - 2 where id=$1", [project]);
    } finally { await admin.end(); }
    await page.reload();
    const made = screen.getByRole("link", { name: /Report draft made.*Spring outreach/s });
    await expect(made).toBeVisible();
    const ranAt = (await (await page.request.get(`/api/workspaces/${tenant}/automatic-steps`)).json()).runs[0].ranAt as string;
    // On the ministry's clock, and the zone is named to a reader whose device is in another one.
    await expect(made).toContainText(new Date(ranAt).toLocaleTimeString("en-US", { timeZone: ministryZone, hour: "numeric", minute: "2-digit", timeZoneName: "short" }));
    await shots(page, "u07-steps-history", width);
    // A step that could not make what it owed: the owner finds one notice in the bell, leading back to this screen.
    const failing = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await failing.connect();
    try { await failing.query("update automation_steps set failed_at = now() where tenant_id=$1 and step='project_report'", [tenant]); }
    finally { await failing.end(); }
    await page.goto(`/workspaces/${tenant}/home`);
    await page.getByRole("button", { name: /^Notifications/ }).first().click();
    const notice = page.getByRole("dialog", { name: "Notifications" }).getByRole("link", { name: /A finished project could not get its report draft/ });
    await expect(notice).toBeVisible();
    await shots(page, "u08-step-failed", width);
    await notice.click();
    await expect(report).toBeChecked();
    await screen.getByRole("button", { name: "Stop all" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Stop all" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(report).not.toBeChecked();
    await expect(made).toBeVisible();
    await made.click();
    await expect(page).toHaveURL(/\/docs\/[0-9a-f-]+$/);
  });
}
