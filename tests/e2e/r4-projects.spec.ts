import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Projects (the founder's navigation reference, the Projects page; the Projects app opens Campaigns): a card per campaign with the app tile, the name,
// its type and task count, and the checklist progress bar with "NN% complete"; chips All, Active, Completed (ended, left out of All) and Archived; Planning and Drafts behind •••. Synthetic campaigns only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Projects on phones: cards with progress, chips, Drafts behind •••", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const [name, type] of [["Autumn Welcome", "conference"], ["City outreach", "local_outreach"]] as const)
    expect((await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name, type } })).status()).toBe(201);
  await page.goto(`/workspaces/${tenant}/campaigns`);
  const main = page.locator("main"), cards = main.locator("[data-campaign-card]");
  await expect(cards).toHaveCount(2);
  for (const name of ["Autumn Welcome", "City outreach"]) {
    await expect(main.locator(`[data-campaign-card="${name}"]`)).toContainText(/ · 0 tasks/);
    await expect(main.locator(`[data-campaign-card="${name}"]`)).not.toContainText(/% complete/);
    await expect(main.locator(`[data-campaign-card="${name}"] [data-slot="progress"]`)).toHaveCount(0);
  }
  const chips = main.getByRole("navigation", { name: "Show projects" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Active"]);
  await expect(chips.getByRole("link", { name: "Completed" })).toBeVisible();
  await expect(main.locator("[data-phone-count]")).toHaveText("2 projects");
  await audit(page, "projects");
  await cards.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/campaigns\/[0-9a-f-]+$/);
  await expect(main.getByText("Project details")).toBeVisible();
  await page.screenshot({ path: `${dir}/campaign-page-390-light.png` });
  await page.goBack();
  await chips.getByRole("button", { name: "Active" }).click();
  await expect(cards).toHaveCount(0);
  await chips.getByRole("button", { name: "All" }).click();
  await expect(cards).toHaveCount(2);
  await main.locator("[data-phone-more]").click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Drafts" })).toBeVisible();
  // One entry: Drafts holds the unfinished ones and the projects still in Planning.
  await expect(page.getByRole("dialog").getByRole("link", { name: "Planning" })).toHaveCount(0);
  await page.getByRole("dialog").getByRole("link", { name: "Drafts" }).click();
  await expect(page).toHaveURL(/\/campaigns\/drafts$/);
  await expect(page.locator("[data-planning-project]")).toHaveCount(2);
  // Archived: an archived project leaves the main list and appears under its own chip (the page's own URL state), marked "Archived".
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("update campaigns set archived_at = now() where tenant_id = $1 and name = 'City outreach'", [tenant]); } finally { await admin.end(); }
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(cards).toHaveCount(1);
  await chips.getByRole("link", { name: "Archived" }).click();
  await expect(page).toHaveURL(/status=archived/);
  await expect(chips.getByRole("link", { name: "Archived" })).toHaveAttribute("aria-current", "page");
  await expect(cards).toHaveCount(1);
  await expect(main.locator('[data-campaign-card="City outreach"]')).toContainText("Archived");
  await chips.getByRole("link", { name: "Completed" }).click();
  await expect(cards).toHaveCount(0);
  await audit(page, "projects-completed");
  // An ended campaign (its last day before today in the ministry's time zone) leaves All and joins the archived one under Completed.
  const again = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await again.connect();
  try { await again.query("update campaigns set start_date = '2020-01-01', end_date = '2020-01-02' where tenant_id = $1 and name = 'Autumn Welcome'", [tenant]); } finally { await again.end(); }
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(cards).toHaveCount(0);
  await chips.getByRole("link", { name: "Completed" }).click();
  await expect(cards).toHaveCount(1);
  await chips.getByRole("link", { name: "Archived" }).click();
  // An archived project opens read only: its options offer no status change.
  await main.locator('[data-campaign-card="City outreach"] a').click();
  await expect(main.getByText("Project details")).toBeVisible();
  await expect(main.locator("[data-project-archived-note]")).toHaveText("Archived. Restore it to see tasks and team.");
  await expect(main.locator("[data-project-restore]")).toBeVisible();
  await page.locator("[data-project-options]").click();
  await expect(page.locator("[data-project-sheet]")).toContainText("Back to projects");
  await expect(page.locator("[data-project-sheet]")).not.toContainText("Change status");
  await page.keyboard.press("Escape");
  await expect(main.getByRole("button", { name: /Activate|Checklist/ })).toHaveCount(0);
  // The same for an admin of the ministry.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), admin2 = await context.newPage();
  const email = await signIn(admin2, `admin-${randomUUID()}@example.test`);
  expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "admin" } })).status()).toBe(200);
  await admin2.goto(page.url());
  await expect(admin2.locator("main").getByText("Project details")).toBeVisible();
  await admin2.locator("[data-project-options]").click();
  await expect(admin2.locator("[data-project-sheet]")).toContainText("Back to projects");
  await expect(admin2.locator("[data-project-sheet]")).not.toContainText("Change status");
  await context.close();
  // Restore from the options sheet, then archive again: it moves back to All and out again, and the admin's rows match the server's rule.
  await page.locator("[data-project-options]").click();
  await page.locator("[data-project-sheet]").getByRole("button", { name: /Restore project/ }).click();
  await expect(main.locator("[data-project-status]")).not.toHaveText("Archived");
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await main.locator('[data-campaign-card="City outreach"] a').click();
  await page.locator("[data-project-options]").click();
  await page.locator("[data-project-sheet]").getByRole("button", { name: /Archive project/ }).click();
  await expect(page.locator("[data-project-sheet]")).toContainText("QR links stop working until you restore it");
  await audit(page, "project-archive-sheet");
  await page.locator("[data-project-sheet]").getByRole("button", { name: "Archive project" }).click();
  await expect(main.locator("[data-project-status]")).toHaveText("Archived");
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(cards).toHaveCount(0);
  // Page two of Archived stays in Archived (more than one page of archived campaigns).
  for (let index = 0; index < 20; index += 1)
    expect((await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: `Old campaign ${index}`, type: "conference" } })).status()).toBe(201);
  const last = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await last.connect();
  try { await last.query("update campaigns set archived_at = now() where tenant_id = $1", [tenant]); } finally { await last.end(); }
  await page.goto(`/workspaces/${tenant}/campaigns?status=archived`);
  await expect(cards).toHaveCount(20);
  await main.getByRole("link", { name: "Next" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/page=2&status=archived/);
  await expect(cards).toHaveCount(2);
});

test("Projects from 1024px: archive and restore from •••, found again under the Archived chip", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, `desktop-archive-${randomUUID()}@example.test`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Desktop Archive Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Harbour outreach", type: "local_outreach" } })).status()).toBe(201);
  const main = page.locator("main"), list = main.getByRole("list", { name: "Projects" }), chips = main.getByRole("navigation", { name: "Show projects" }).filter({ visible: true });
  const pictures = async (name: string) => {
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const mode of ["light", "dark"] as const) {
        await scheme(page, mode);
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => v.id), `${name} ${width} ${mode}`).toEqual([]);
        await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
      }
    }
    await scheme(page, "light");
  };
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await list.getByRole("link", { name: /Harbour outreach/ }).click();
  await page.locator("[data-project-options]").click();
  // A small menu, then a dialog: nothing slides up from the bottom edge.
  await page.locator("[data-project-menu]").getByRole("menuitem", { name: /Archive project/ }).click();
  await expect(page.locator("[data-project-sheet]")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toContainText("QR links stop working until you restore it");
  await pictures("project-archive-desktop");
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive project" }).click();
  await expect(main.locator("[data-project-status]")).toHaveText("Archived");

  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(main.getByRole("link", { name: /Harbour outreach/ })).toHaveCount(0);
  await chips.getByRole("link", { name: "Archived" }).click();
  await expect(page).toHaveURL(/status=archived/);
  await expect(chips.getByRole("link", { name: "Archived" })).toHaveAttribute("aria-current", "page");
  await expect(list.getByRole("link", { name: /Harbour outreach/ })).toContainText("Archived");
  await pictures("projects-archived-desktop");

  await list.getByRole("link", { name: /Harbour outreach/ }).click();
  await expect(main.locator("[data-project-archived-note]")).toBeVisible();
  await pictures("project-archived-page-desktop");
  await main.locator("[data-project-restore]").click();
  await expect(main.locator("[data-project-status]")).not.toHaveText("Archived");
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(list.getByRole("link", { name: /Harbour outreach/ })).toBeVisible();

  // A member reads the project but neither archives nor restores it (the server refuses too: role matrix).
  await list.getByRole("link", { name: /Harbour outreach/ }).click();
  await expect(page).toHaveURL(/\/campaigns\/[0-9a-f-]+$/);
  const projectUrl = page.url();
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), member = await context.newPage();
  const email = await signIn(member, `desktop-member-${randomUUID()}@example.test`);
  expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
  await member.goto(projectUrl);
  await member.locator("[data-project-options]").click();
  await expect(member.locator("[data-project-menu]")).toContainText("Back to projects");
  await expect(member.locator("[data-project-menu]")).not.toContainText("Archive project");
  await expect(member.locator("[data-project-restore]")).toHaveCount(0);
  await context.close();
});
