import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { openPageMenu, unifiedNavOn } from "./helpers/unified-nav";

// People features (founder decision, 13 Dec 2026): Organizations and Pipelines are switched in ministry settings and leave the menus when off.
// Test ministries start with both on (playwright.config). Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R4_SHOTS ?? "audit-shots";

const listed = async (page: Page, name: string, phone: boolean) =>
  (phone ? page.locator("[data-phone-page-sheet]").getByRole("link", { name, exact: true }) : page.getByRole("menuitem", { name, exact: true })).count();

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`People features switch the menus at ${width}`, async ({ page }) => {
    test.skip(!unifiedNavOn, "the settings pop-up and page picker ship with the unified menu");
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Riverside Chapel", audience: "church" } })).json()).tenantId as string;
    const company = await (await page.request.post(`/api/workspaces/${tenant}/companies`, { headers: { origin }, data: { name: "Hope Bakery" } })).json() as { id: string };
    const people = `/workspaces/${tenant}/crm/people`;
    await page.goto(people);
    await openPageMenu(page);
    expect(await listed(page, "Organizations", width < 1024)).toBe(1);
    await page.keyboard.press("Escape");

    await page.goto(`${people}?settings=ministry/general`);
    const screen = page.locator('[data-settings-screen="ministry/general"]');
    for (const name of ["Organizations", "Pipelines"]) {
      const toggle = screen.getByRole("switch", { name });
      await expect(toggle).toBeChecked();
      await expect(toggle).toBeEnabled();
      // The switch never goes grey, so only the server's answer says it is stored; leaving before it would read the old menus.
      const saved = page.waitForResponse((response) => response.url().endsWith("/people-features") && response.ok());
      await toggle.click();
      await expect(toggle).not.toBeChecked();
      await saved;
      await expect(toggle).toBeEnabled();
    }
    await page.screenshot({ path: `${dir}/people-features-${width}.png` });

    await page.goto(people);
    await openPageMenu(page);
    expect(await listed(page, "Organizations", width < 1024)).toBe(0);
    expect(await listed(page, "Pipelines", width < 1024)).toBe(0);
    await page.screenshot({ path: `${dir}/people-features-menu-${width}.png` });
    await page.keyboard.press("Escape");
    // Reports, Tasks and Imports follow the switches.
    await page.goto(`/workspaces/${tenant}/crm/reports${width < 1024 ? "?report=overview" : ""}`);
    const report = width < 1024 ? page.getByTestId("reports-page").filter({ visible: true }) : page.getByRole("main");
    await expect(report.getByText("Tasks completed").first()).toBeVisible();
    for (const text of ["Journey cards added", "Completed journeys", "People with a journey card", "Journey cards by outcome", "Ministry totals"]) await expect(report.getByText(text, { exact: true })).toHaveCount(0);
    await page.screenshot({ path: `${dir}/people-features-reports-${width}.png` });
    await page.goto(`/workspaces/${tenant}/crm/imports`);
    await expect(page.getByRole("main").getByRole("heading", { name: /^Imports/ })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("organization");
    // Forms offer no organization while the feature is off.
    await page.goto(`/workspaces/${tenant}/crm/tasks`);
    await page.locator("main [data-list-add], main button:has-text('Add task')").first().evaluate((button) => (button as HTMLElement).click());
    const form = page.locator('[data-quick-create="task"]');
    await form.getByRole("button", { name: "More details" }).click();
    await expect(form.getByRole("button", { name: "Choose Person" })).toBeVisible();
    await expect(form.getByRole("button", { name: "Choose Organization" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    // A direct link still opens the record.
    await page.goto(`/workspaces/${tenant}/crm/companies/${company.id}`);
    await expect(page.locator("main").getByText("Hope Bakery").first()).toBeVisible();
    await page.screenshot({ path: `${dir}/people-features-direct-${width}.png` });
  });
}

// A switch is never turned off while it saves: the last choice is stored, also when the page is left at once.
test("a people switch stays usable while it saves, and leaving at once keeps the last choice", async ({ page }) => {
  test.skip(!unifiedNavOn, "the settings pop-up ships with the unified menu");
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Riverside Chapel", audience: "church" } })).json()).tenantId as string;
  const settings = `/workspaces/${tenant}/crm/people?settings=ministry/general`;
  const toggle = page.locator('[data-settings-screen="ministry/general"]').getByRole("switch", { name: "Organizations" });
  let release = () => {}, held = 0;
  const gate = new Promise<void>((done) => { release = done; });
  await page.route(`**/api/workspaces/${tenant}/people-features`, async (route) => { if (route.request().method() === "PATCH" && held++ === 0) await gate; await route.continue(); });
  await page.goto(settings);
  await toggle.click();
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toBeChecked();
  const last = page.waitForResponse((response) => response.url().endsWith("/people-features") && response.request().method() === "PATCH" && response.request().postDataJSON().organizations === true);
  release();
  await last;
  await page.reload();
  await expect(toggle).toBeChecked();
  await page.unroute(`**/api/workspaces/${tenant}/people-features`);
  // The page is read again only once the change is stored; reading sooner could show the old state.
  const off = page.waitForResponse((response) => response.url().endsWith("/people-features") && response.request().method() === "PATCH" && response.ok());
  await toggle.click();
  await off;
  await page.reload();
  // What was chosen is shown at once and is what gets stored.
  await expect(toggle).not.toBeChecked();
  await expect.poll(async () => (await (await page.request.get(`/api/workspaces/${tenant}/people-features`)).json() as { organizations: boolean }).organizations).toBe(false);
  await page.reload();
  await expect(toggle).not.toBeChecked();
});

test("a switch pressed while the stored value is being read back stays as pressed", async ({ page }) => {
  test.skip(!unifiedNavOn, "the settings pop-up ships with the unified menu");
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Riverside Chapel", audience: "church" } })).json()).tenantId as string;
  const toggle = page.locator('[data-settings-screen="ministry/general"]').getByRole("switch", { name: "Organizations" });
  // A choice that left with an earlier page, and a slow read of what is stored.
  await page.addInitScript((key) => { if (!window.name) { window.name = "seen"; sessionStorage.setItem(key, JSON.stringify({ organizations: false, pipelines: false })); } }, `harvest:people-features:${tenant}`);
  await page.route(`**/api/workspaces/${tenant}/people-features`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const stored = await route.fetch({ maxRetries: 1 });
    await new Promise((done) => setTimeout(done, 2000));
    await route.fulfill({ response: stored });
  });
  const read = page.waitForResponse((response) => response.url().endsWith("/people-features") && response.request().method() === "GET", { timeout: 60_000 });
  await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry/general`);
  await expect(toggle).not.toBeChecked();
  await page.waitForTimeout(1700);
  await toggle.click();
  await read;
  await page.waitForTimeout(500);
  await expect(toggle).toBeChecked();
});
