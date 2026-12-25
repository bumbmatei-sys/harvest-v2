import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { seedFollowUp } from "./helpers/follow-up";
import { dir, finishReport, look, send, today } from "./helpers/journey";

// WF-01 (workflows PRD, section 13): an outreach project to its report, with a follow-up case that outlives the project. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`WF-01 evangelist: outreach project to report, with a case that outlives the project, at ${width}px`, async ({ page, browser }) => {
    test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const { tenantId, root, apiRoot, cases } = await seedFollowUp(page, browser, ["Synthetic Visitor"]);
    const project = ((await send(page, "get", `${apiRoot}/campaigns`)).items?.[0] ?? (await send(page, "get", `${apiRoot}/campaigns`)).campaigns[0]).id as string;
    await send(page, "post", `${apiRoot}/campaigns/${project}/boards/tasks`, { title: "Set up the welcome desk", board: "general" });
    const line = `${apiRoot}/campaigns/${project}/budget`;
    await send(page, "post", `${line}/expenses`, { spentOn: today(), amountCents: "4500", category: "other", description: "Printed cards" });
    // The case takes a next step, then the report is finished and the project archived.
    const version = (await send(page, "get", `${apiRoot}/followup-cases/${cases[0].id}`)).version as number;
    await send(page, "patch", `${apiRoot}/followup-cases/${cases[0].id}`, { dueOn: "2027-02-01", nextAction: "call", version });
    await finishReport(page, apiRoot, project, "Three evenings; one visitor asked for follow-up.");
    await page.goto(`${root}/campaigns/${project}?tab=report`);
    await expect(page.locator('[data-report-finished="1"]')).toContainText("Three evenings");
    await look(page, "wf01-report", width);
    await send(page, "post", `${apiRoot}/campaigns/${project}/archive`, { archived: true });
    await page.goto(`${root}/connect/follow-up/${cases[0].id}`);
    // The plan opens from its row (a phone has it behind the row; a computer may show it already).
    const plan = page.locator("[data-follow-up-plan]"), openPlan = async () => {
      await expect(plan.or(page.locator('[data-case-row="plan"]:visible')).first()).toBeVisible();
      if (await plan.count() === 0) await page.locator('[data-case-row="plan"]:visible').click();
      await expect(plan).toBeVisible();
    };
    await openPlan();
    await expect(plan.locator("select")).toHaveValue("call");
    await plan.locator("select").selectOption("meet");
    await expect.poll(async () => { await page.reload(); await openPlan(); return plan.locator("select").inputValue(); }).toBe("meet");
    await look(page, "wf01-case-after-archive", width);
    expect(tenantId).toBeTruthy();
  });
}
