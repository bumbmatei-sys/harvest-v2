import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { dir, finishReport, look, send, today } from "./helpers/journey";

// WF-05 (workflows PRD, section 13): a funded initiative with a task and an event, one ledger and an aggregate report. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`WF-05 nonprofit: a funded initiative, its ledger corrected, and an aggregate report at ${width}px`, async ({ page }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const tenant = (await send(page, "post", "/api/workspaces", { name: "Grace Relief", audience: "ministry_nonprofit" })).tenantId as string;
    const root = `/workspaces/${tenant}`, api = `/api${root}`;
    const project = (await send(page, "post", `${api}/campaigns`, { name: "Winter food drive", type: "local_outreach" })).id as string;
    await send(page, "post", `${api}/campaigns/${project}/boards/tasks`, { title: "Collect the parcels", board: "general" });
    const event = randomUUID(), start = Date.now() + 3 * 86_400_000;
    await send(page, "put", `${api}/events/${event}`, { version: 0, title: "Packing evening", description: "", timeZone: "Europe/Bucharest", capacity: null, reminderMinutes: null, joinUrl: null,
      startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() });
    await send(page, "put", `${api}/campaigns/${project}/events`, { eventId: event, linked: true });
    await send(page, "post", `${api}/giving/gifts`, { amountCents: "30000", currency: "USD", campaignId: project, giftDate: today(), confirmed: true });
    // The same expense sent twice is recorded once; a wrong one is voided and no longer counted.
    const expenses = `${api}/campaigns/${project}/budget/expenses`, key = randomUUID();
    const food = { spentOn: today(), amountCents: "12000", category: "hospitality_food", description: "Food parcels" };
    await send(page, "post", expenses, food, key);
    await send(page, "post", expenses, food, key);
    const wrong = await send(page, "post", expenses, { spentOn: today(), amountCents: "99900", category: "other", description: "Entered by mistake" });
    const entered = wrong.expenses.find((item: { id: string }) => item.id === wrong.id) as { version: number };
    await send(page, "delete", `${expenses}/${wrong.id}`, { version: entered.version });
    const done = await finishReport(page, api, project, "Parcels were packed and handed out.");
    expect(done.finished[0].figures.budget.spentCents).toBe("12000");
    expect(done.finished[0].raised).toEqual([{ currency: "USD", raisedCents: "30000" }]);
    await page.goto(`${root}/campaigns/${project}?tab=report`);
    await expect(page.locator('[data-report-finished="1"]')).toContainText("$120");
    await look(page, "wf05-report", width);
    // Archived, the money stays where it was.
    await send(page, "post", `${api}/campaigns/${project}/archive`, { archived: true });
    await page.goto(`${root}/campaigns/${project}?tab=report`);
    await expect(page.locator('[data-report-finished="1"]')).toContainText("$120");
  });
}
