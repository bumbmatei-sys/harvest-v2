import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { dir, finishReport, look, send, today } from "./helpers/journey";

// WF-03 (workflows PRD, section 13): a mission project, a partner, a confirmed gift and an expense, a report and an update draft. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`WF-03 missionary: a mission with a partner, a gift, an expense, a report and an update draft at ${width}px`, async ({ page }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const tenant = (await send(page, "post", "/api/workspaces", { name: "Grace Mission", audience: "evangelist_missionary" })).tenantId as string;
    const root = `/workspaces/${tenant}`, api = `/api${root}`;
    const project = (await send(page, "post", `${api}/campaigns`, { name: "Valley mission", type: "mission_trip", description: "Two weeks with a village church." })).id as string;
    const person = (await send(page, "post", `${api}/contacts`, { name: "Synthetic Partner", email: `partner-${randomUUID().slice(0, 8)}@example.invalid` })).id as string;
    await send(page, "put", `${api}/campaigns/${project}/links`, { kind: "person", targetId: person, linked: true, partner: true });
    await send(page, "post", `${api}/campaigns/${project}/boards/tasks`, { title: "Pack the supplies", board: "general" });
    await send(page, "post", `${api}/giving/gifts`, { amountCents: "20000", currency: "USD", campaignId: project, contactId: person, giftDate: today(), confirmed: true });
    await send(page, "post", `${api}/campaigns/${project}/budget/expenses`, { spentOn: today(), amountCents: "7500", category: "travel_transport", description: "Bus tickets" });
    await page.goto(`${root}/campaigns/${project}`);
    await expect(page.locator('[data-linked-row="person"]').filter({ visible: true })).toContainText("Partner");
    await look(page, "wf03-project", width);
    const done = await finishReport(page, api, project, "The team served for two weeks.");
    // One gift and one expense, each counted once.
    expect(done.finished[0].raised).toEqual([{ currency: "USD", raisedCents: "20000" }]);
    expect(done.finished[0].figures.budget.spentCents).toBe("7500");
    await page.goto(`${root}/campaigns/${project}?tab=report`);
    await expect(page.locator('[data-report-finished="1"]')).toContainText("$200");
    await look(page, "wf03-report", width);
    const made = await send(page, "post", `${api}/linked-drafts`, { source: "project", sourceId: project, target: "article", requestId: randomUUID() });
    await page.goto(made.href);
    await expect(page.locator("[data-draft-origin]").getByText(/Valley mission/).filter({ visible: true })).toBeVisible();
    await look(page, "wf03-update-draft", width);
  });
}
