import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U07: "Next step" on a person, event, project, form and gift opens the existing editor with the record filled in and returns to the same place.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const expect = check.configure({ timeout: 30_000 });

async function pictures(page: Page, name: string, widths = [390, 1440], focus?: Locator) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await focus?.evaluate((node) => node.scrollIntoView({ block: "center" }));
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} overflow`).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png`, animations: "disabled" });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The same page opened again at phone width: what picks a sheet over a dialog is decided as the page and the form open. */
async function asPhone(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
}

/** An open menu fails axe by design (focus stays outside it), so it is only pictured, light and dark. */
async function shoot(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png`, animations: "disabled" });
  }
}

test("the next step from a person, an event, a project, a form and a gift", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(shots, { recursive: true });
  await signIn(page, `next-${randomUUID()}@example.invalid`);
  const post = async (url: string, data: unknown, headers: Record<string, string> = {}) => {
    const response = await page.request.post(url, { headers: { origin, ...headers }, data });
    expect(response.ok(), `${url} ${await response.text()}`).toBe(true);
    return response.json() as Promise<{ id: string; tenantId: string }>;
  };
  const tenant = (await post("/api/workspaces", { name: "Synthetic Next Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, root = `/workspaces/${tenant}`;
  const person = (await post(`${api}/contacts`, { name: "Synthetic Donor" })).id;
  const project = (await post(`${api}/campaigns`, { name: "Harbour outreach", type: "conference" }, { "Idempotency-Key": randomUUID() })).id;
  // Twenty newer projects: the first one is no longer in the list the quick forms load.
  for (let n = 1; n <= 21; n++) await post(`${api}/campaigns`, { name: `Newer project ${n}`, type: "conference" }, { "Idempotency-Key": randomUUID() });
  const form = (await post(`${api}/crm/forms`, { template: "prayer", destination: { type: "people" } })).id;
  const event = randomUUID(), startsAt = new Date(Date.now() + 7 * 86_400_000), endsAt = new Date(startsAt.getTime() + 3_600_000);
  expect((await page.request.put(`${api}/events/${event}`, { headers: { origin }, data: { version: 0, title: "Harbour evening", timeZone: "UTC", startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() } })).ok()).toBe(true);
  const menu = page.locator("[data-next-step]").filter({ visible: true }), sheet = page.getByRole("dialog");

  // Person: the follow-up form opens with the person in it; closing leaves us on the person.
  await page.goto(`${root}/crm/people/${person}`);
  await pictures(page, "next-step-person", [1440]);
  await menu.click();
  await shoot(page, "next-step-person-menu", 1440);
  await page.getByRole("menuitem", { name: "Schedule follow-up" }).click();
  await expect(sheet).toContainText("Synthetic Donor");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`${person}$`));

  // Serving: People has no email for them, so the form asks; a project is chosen first, with "New project" on top.
  await post(`${api}/volunteers`, { action: "role", name: "Welcome team" });
  await page.reload();
  await menu.click();
  await page.getByRole("menuitem", { name: "Add to a project" }).click();
  await expect(sheet.getByLabel("Project").locator("option").first()).toHaveText("New project");
  await page.keyboard.press("Escape");
  await menu.click();
  await page.getByRole("menuitem", { name: "Invite to serve" }).click();
  await expect(sheet.getByLabel("Email")).toHaveValue("");
  await sheet.getByLabel("Email").fill("synthetic-helper@example.invalid");
  await pictures(page, "next-step-person-invite", [1440]);
  await page.keyboard.press("Escape");
  await asPhone(page);
  await page.locator("[data-record-more]").click();
  await page.getByRole("menuitem", { name: "Invite to serve" }).click();
  await expect(page.locator('[data-slot="phone-sheet"]')).toBeVisible();
  await expect(sheet.getByLabel("Team")).toBeVisible();
  await sheet.getByLabel("Email").fill("synthetic-helper@example.invalid");
  await shoot(page, "next-step-person-invite", 390);
  await sheet.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(sheet.locator("[data-invite-shared]")).toBeVisible();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toHaveCount(0);
  await asPhone(page);
  await page.locator("[data-record-more]").click();
  await expect(page.getByRole("menuitem", { name: "Invite to serve" })).toBeVisible();
  await shoot(page, "next-step-person-menu", 390);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Event: a task to prepare is already worded; Volunteers has a way back.
  await page.goto(`${root}/events/${event}`);
  await menu.click();
  await page.getByRole("menuitem", { name: "Add a task to prepare" }).click();
  await expect(sheet.getByRole("textbox", { name: "Remind me to" })).toHaveValue("Prepare Harbour evening");
  await sheet.getByRole("button", { name: "Save reminder" }).click();
  await expect(sheet).toHaveCount(0);
  await menu.click();
  await page.getByRole("menuitem", { name: "Assign volunteers" }).click();
  await expect(page).toHaveURL(/volunteers\?from=/);
  await page.locator("[data-next-step-back]").click();
  await expect(page).toHaveURL(new RegExp(`events/${event}$`));

  // Project: a new event already belongs to it.
  await page.goto(`${root}/campaigns/${project}`);
  await expect(menu).toBeVisible();
  await pictures(page, "next-step-project", [1440]);
  await menu.click();
  await page.getByRole("menuitem", { name: "Add event" }).click();
  await expect(sheet.getByLabel("Project")).toHaveValue(project);
  await pictures(page, "next-step-project-event", [1440]);
  await page.keyboard.press("Escape");
  await asPhone(page);
  await page.locator("[data-project-options]").click();
  await page.locator('[data-project-next="addEvent"]').click();
  await expect(sheet.getByLabel("Project")).toHaveValue(project);
  await pictures(page, "next-step-project-event", [390]);
  await page.goto(`${root}/campaigns/${project}`);
  await menu.click();
  await page.getByRole("menuitem", { name: "Add event" }).click();
  await sheet.getByLabel("Name").fill("Quay supper");
  await sheet.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(async () => ((await (await page.request.get(`${api}/campaigns/${project}/events`)).json()) as { events: { title: string }[] }).events.map((found) => found.title)).toContain("Quay supper");
  await page.keyboard.press("Escape");

  // The project's report: drafted, sent to review and finished, with that day's figures.
  await page.goto(`${root}/campaigns/${project}?tab=report`);
  const report = page.locator("[data-project-report]");
  await report.getByRole("button", { name: "Start the report" }).click();
  await report.getByLabel("What happened").fill("We met on the quay and many stayed to talk.");
  await pictures(page, "project-report-draft", [390, 1440]);
  // A slow save: what is typed meanwhile stays, and leaving with it unsaved asks first.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/report", async (route) => { if (route.request().method() === "POST") await held; await route.continue(); });
  const words = report.getByLabel("What happened");
  const more = report.locator("[data-report-more]"), choose = async (name: string) => { await more.first().click(); await page.getByRole("menuitem", { name }).click(); };
  await choose("Save draft");
  await words.pressSequentially(" More came later.");
  release();
  await expect(more.first()).toBeEnabled();
  await expect(words).toHaveValue("We met on the quay and many stayed to talk. More came later.");
  await page.unroute("**/report");
  await page.getByRole("link", { name: "Home" }).filter({ visible: true }).first().click();
  const leaving = page.getByRole("alertdialog");
  await expect(leaving).toContainText("Leave without saving?");
  await leaving.getByRole("button", { name: "Stay" }).click();
  await words.fill("We met on the quay and many stayed to talk.");
  await report.getByRole("button", { name: "Send to review" }).click();
  await expect(report.getByRole("button", { name: "Finish report" })).toBeVisible();
  await pictures(page, "project-report-review", [390, 1440]);
  await report.getByRole("button", { name: "Finish report" }).click();
  await expect(report.locator('[data-report-finished="1"]')).toContainText("We met on the quay");
  await pictures(page, "project-report-finished", [390, 1440]);
  await expect(report.locator("[data-report-finished]")).not.toContainText("0 of 0");
  await choose("Reopen");
  await expect(report.locator('[data-report-open="review"]')).toBeVisible();
  await pictures(page, "project-report-reopened", [390, 1440]);

  // Template preview: the wizard's last step lists what the project type starts with, each one unticked or kept.
  const draft = (await post(`${api}/campaigns/drafts`, { type: "conference" }, { "Idempotency-Key": randomUUID() })).id;
  const step = async (version: number, name: string, data: unknown) => {
    const response = await page.request.patch(`${api}/campaigns/drafts/${draft}`, { headers: { origin }, data: { version, step: name, data } });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json() as { version: number }).version;
  };
  let version = (await (await page.request.get(`${api}/campaigns/drafts/${draft}`)).json() as { version: number }).version;
  version = await step(version, "basics", { name: "Synthetic autumn conference" });
  await step(version, "place", { country: "GB", cityRegion: "Lincoln", startDate: "2027-06-10", endDate: "2027-06-12", timeZone: "Europe/London", structure: "single" });
  await page.goto(`${root}/campaigns/drafts/${draft}`);
  // The dev server renders first and hydrates after: a click before React attaches is lost.
  await page.waitForFunction(() => { const button = document.querySelector("[data-project-create]"); return !!button && Object.keys(button).some((key) => key.startsWith("__reactProps")); });
  await page.locator('[data-project-row="starters"]').click();
  const starters = page.locator("[data-wizard-starters]");
  await expect(starters).toBeVisible();
  await pictures(page, "project-template-preview", [390, 1440], starters);

  // Form: a task named after it.
  await page.goto(`${root}/crm/forms/${form}`);
  await menu.click();
  await page.getByRole("menuitem", { name: "Add a task" }).click();
  await expect(sheet.getByRole("textbox", { name: "Remind me to" })).toHaveValue(/^Follow up /);
  await page.keyboard.press("Escape");

  // Gift: thank the donor from the receipt, or open them and come back.
  const fund = (await post(`${api}/fundraising`, { title: "Harbour fund", goalCents: "100000", currency: "USD" }, { "idempotency-key": randomUUID() })).id;
  const gift = (await post(`${api}/fundraising/${fund}/gifts`, { amountCents: "2500", giftDate: new Date().toISOString().slice(0, 10), contactId: person, confirmed: true }, { "idempotency-key": randomUUID() })).id;
  await page.goto(`${root}/giving/gifts/${gift}/receipt`);
  await menu.click();
  await page.getByRole("menuitem", { name: "Say thank you" }).click();
  await expect(sheet.getByRole("textbox", { name: "What to discuss" })).toHaveValue("Thank you for the gift");
  await expect(sheet).toContainText("Synthetic Donor");
  await pictures(page, "next-step-gift-thanks", [1440]);
  await page.keyboard.press("Escape");
  await asPhone(page);
  await menu.click();
  await page.getByRole("menuitem", { name: "Say thank you" }).click();
  await expect(page.locator('[data-slot="phone-sheet"]')).toBeVisible();
  await shoot(page, "next-step-gift-thanks", 390);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  // Nothing on the receipt runs past the phone's edge.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-receipt-pdf]")).toBeVisible();
  expect(await page.evaluate(() => [...document.querySelectorAll("[data-print-document] [data-slot=card]")].filter((card) => card.getBoundingClientRect().right > window.innerWidth).length)).toBe(0);
  await pictures(page, "gift-receipt", [390]);
  await page.setViewportSize({ width: 390, height: 844 });
  // On a phone only Download stays on the page; the next steps, Print and the footer are in the round menu.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-receipt-pdf]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print" }).filter({ visible: true })).toHaveCount(0);
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Print" })).toBeVisible();
  await shoot(page, "next-step-gift-menu", 390);
  await page.keyboard.press("Escape");
  await page.goto(`${root}/campaigns/${project}`);
  await page.locator("[data-project-options]").click();
  await expect(page.locator('[data-project-next="addEvent"]')).toBeVisible();
  await shoot(page, "next-step-project-menu", 390);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/giving/gifts/${gift}/receipt`);
  await menu.click();
  await page.getByRole("menuitem", { name: "Open donor" }).click();
  await expect(page).toHaveURL(new RegExp(`people/${person}\\?from=`));
  await page.getByRole("link", { name: "Back", exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`gifts/${gift}/receipt$`));

  // "New project" keeps the person: after creating it, even from a reopened draft, you are back on adding them to its team.
  await page.goto(`${root}/crm/people/${person}`);
  await menu.click();
  await page.getByRole("menuitem", { name: "Add to a project" }).click();
  await sheet.getByLabel("Project").selectOption({ label: "New project" });
  await sheet.getByRole("link", { name: "New project" }).click();
  await page.getByRole("radio", { name: /^Conference/ }).click();
  await expect(page).toHaveURL(/campaigns\/drafts\/[0-9a-f-]{36}$/);
  const made = page.url().split("/").pop()!;
  await page.goto(root);
  let at = (await (await page.request.get(`${api}/campaigns/drafts/${made}`)).json() as { version: number }).version;
  for (const [name, data] of [["basics", { name: "Person's new project" }], ["place", { country: "GB", cityRegion: "Lincoln", startDate: "2027-09-10", endDate: "2027-09-12", timeZone: "Europe/London", structure: "single" }]] as const) {
    const saved = await page.request.patch(`${api}/campaigns/drafts/${made}`, { headers: { origin }, data: { version: at, step: name, data } });
    expect(saved.ok(), await saved.text()).toBe(true);
    at = (await saved.json() as { version: number }).version;
  }
  await page.goto(`${root}/campaigns/drafts/${made}`);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(new RegExp(`people/${person}`));
  await expect(sheet.getByLabel("Project").locator("option:checked")).toHaveText("Person's new project");
  await sheet.getByLabel("Email").fill("synthetic-helper@example.invalid");
  await sheet.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(sheet.locator("[data-invite-shared]")).toBeVisible();
});
