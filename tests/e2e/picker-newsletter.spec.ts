import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A picker never ends in "none yet" (founder, 23 Dec 2026): in a ministry with no list and no sign-up form, each newsletter picker makes one on the spot
// and comes back with it chosen, keeping what was typed.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

/** The reviewers' phone pictures, light and dark (CI uploads audit-shots/). */
async function shots(page: Page, name: string) {
  const paint = (theme: string) => page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, theme);
  for (const theme of ["light", "dark"]) {
    await paint(theme);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `audit-shots/${name}-390-${theme}.png` });
  }
  await paint("light");
}

async function ministry(page: Page) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
}
async function newList(page: Page, name: string) {
  const dialog = page.getByRole("dialog", { name: "New list" });
  await dialog.getByLabel("List name").fill(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
}

test("automation dialog: a list and a sign-up form are made on the spot and chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/newsletter/automations`);
  await page.getByRole("button", { name: "New automation" }).click();
  const dialog = page.getByRole("dialog").filter({ has: page.locator("#auto-name") });
  await dialog.locator("#auto-name").fill("Welcome series");
  await dialog.locator("#auto-list").click();
  await page.locator("[data-create-new]").click();
  await newList(page, "Sunday letter");
  await expect(dialog.locator("#auto-list")).toContainText("Sunday letter");
  await dialog.locator("#auto-kind").selectOption("form");
  await dialog.locator("#auto-form").click();
  await page.locator("[data-create-new]").click();
  const form = page.getByRole("dialog", { name: "New sign-up form" });
  // The only list comes chosen.
  await form.getByRole("button", { name: "Create form" }).click();
  await expect(form).toHaveCount(0);
  await expect(dialog.locator("#auto-form")).not.toContainText("Choose");
  await expect(dialog.locator("#auto-name")).toHaveValue("Welcome series");
  await expect(dialog.getByRole("button", { name: "Create" })).toBeEnabled();
});

test("sign-up form dialog, its settings and the send step: a list is made on the spot and chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/newsletter/forms`);
  await page.getByRole("button", { name: "New sign-up form" }).first().click();
  const form = page.getByRole("dialog", { name: "New sign-up form" });
  await form.locator("[data-create-new]").click();
  await newList(page, "Sunday letter");
  await expect(form.getByRole("checkbox", { name: "Sunday letter" })).toBeChecked();
  await form.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(/\/newsletter\/forms\/[0-9a-f-]{36}$/);

  await page.getByRole("tab", { name: "Settings", exact: true }).click();
  await page.locator("[data-form-settings] [data-create-new]").click();
  await newList(page, "Prayer letter");
  await expect(page.locator("[data-signup-lists]").getByRole("checkbox", { name: /Prayer letter/ })).toBeChecked();

  const campaign = await page.request.post(`/api/workspaces/${tenant}/newsletter/campaigns`, { headers: { origin }, data: { name: "Harvest news", subject: "News", selection: { listIds: [], segmentIds: [] }, starterId: "ministry-update" } });
  expect(campaign.ok(), await campaign.text()).toBe(true);
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${((await campaign.json()) as { id: string }).id}`);
  const audience = page.locator("[data-audience-fields]");
  // The row can be pressed before the page is live.
  await expect(async () => { await page.locator('[data-editor-row="audience"]').click({ timeout: 5_000 }); await expect(audience).toBeVisible({ timeout: 5_000 }); }).toPass({ timeout: 60_000 });
  await audience.locator("[data-create-new]").click();
  await newList(page, "Youth letter");
  await expect(audience.getByRole("checkbox", { name: "Youth letter" })).toBeChecked();
});

test("phone: an empty Automations page starts one in the bottom drawer, and an empty picker says nothing until a search fails", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/newsletter/automations`);
  await page.locator("[data-slot=empty]").getByRole("button", { name: "New automation" }).click();
  const drawer = page.locator('[data-slot=phone-sheet][data-quick-create="automation"]');
  await expect(drawer).toBeVisible();
  await shots(page, "new-automation");
  await drawer.locator("#auto-list").click();
  await expect(page.locator("[data-create-new]")).toBeVisible();
  await expect(page.getByText("No lists yet.")).toHaveCount(0);
  await expect(page.getByText("No match")).toHaveCount(0);
  await page.getByPlaceholder("Search lists").fill("zzz");
  await expect(page.getByText("No match")).toBeVisible();
});
