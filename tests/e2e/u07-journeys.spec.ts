import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { seedFollowUp } from "./helpers/follow-up";

// U07-09: the acceptance journeys of the workflows PRD (section 13) that cross several modules, each walked on a phone and a computer on one set of
// records. The other journeys, and every required refusal, are mapped in docs/acceptance/u07-journeys.md. Synthetic records; nothing is sent or charged.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";
const headers = { origin };

async function send(page: Page, method: "post" | "put" | "patch" | "get", url: string, data?: unknown) {
  const response = await page.request[method](url, { headers: { ...headers, "idempotency-key": randomUUID() }, ...(data === undefined ? {} : { data }) });
  expect(response.ok(), `${method} ${url}: ${await response.text()}`).toBe(true);
  return response.json();
}
/** The page as a person sees it: no sideways scroll, and a picture. */
async function look(page: Page, name: string, width: number) {
  await settleForAxe(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} sideways scroll`).toBe(true);
  await page.screenshot({ path: `${dir}/u07-journey-${name}-${width}.png` });
}
const today = () => new Date().toISOString().slice(0, 10);
async function finishReport(page: Page, api: string, project: string, summary: string) {
  const report = `${api}/campaigns/${project}/report`;
  await send(page, "post", report, { action: "start" });
  await send(page, "post", report, { action: "submit", revision: 1, summary });
  return send(page, "post", report, { action: "finish", revision: 2 });
}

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
    await expect(page.locator("[data-follow-up-plan] select")).toHaveValue("call");
    await page.locator("[data-follow-up-plan] select").selectOption("meet");
    await expect.poll(async () => { await page.reload(); return page.locator("[data-follow-up-plan] select").inputValue(); }).toBe("meet");
    await look(page, "wf01-case-after-archive", width);
    expect(tenantId).toBeTruthy();
  });

  test(`WF-03 and WF-05: a funded mission with a partner, a gift, an expense, a report and an update draft at ${width}px`, async ({ page }) => {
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
