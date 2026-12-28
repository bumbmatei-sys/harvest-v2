import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// What was just saved is there without a reload (founder, 26 Dec 2026): after Back, and on the list under the Create sheet. Phone size. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the Create sheet rows ship with the unified menu");

const create = async (page: Page, kind: string) => { await page.locator("[data-phone-create]").click(); await page.locator(`[data-create-kind="${kind}"]`).click(); };
const save = (page: Page) => page.getByRole("dialog").locator("button[type=submit]").click();
const listed = (page: Page, text: string) => page.locator("main").getByText(text).filter({ visible: true }).first();

test("a saved item is on its list after Back and under the Create sheet, without a reload", async ({ page }) => {
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  // Everything after this point is one visit: a reload would hide the fault.
  await page.goto(`${root}/crm/companies`);
  await create(page, "organization");
  await page.getByRole("dialog").locator("#company-name").fill("Hope Food Bank");
  await save(page);
  await expect(page).toHaveURL(/\/crm\/companies\/[^/?]+$/);
  await expect(listed(page, "Hope Food Bank")).toBeVisible();
  // Back can show the cached list with no connection. It updates when the connection returns.
  await page.context().setOffline(true);
  try {
    await page.goBack();
    await expect(page).toHaveURL(/\/crm\/companies$/);
    await expect(listed(page, "No organizations yet")).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
  await expect(listed(page, "Hope Food Bank")).toBeVisible();

  // A rename on the record, then Back to the list.
  await listed(page, "Hope Food Bank").click();
  await expect(page).toHaveURL(/\/crm\/companies\/[^/?]+$/);
  await page.locator("main").getByRole("button", { name: "Hope Food Bank" }).click();
  await page.locator("main input:focus").fill("Hope Pantry");
  const renamed = page.waitForResponse((response) => response.request().method() === "PATCH" && response.ok());
  await page.keyboard.press("Enter");
  await renamed;
  await page.goBack();
  await expect(page).toHaveURL(/\/crm\/companies$/);
  await expect(listed(page, "Hope Pantry")).toBeVisible();

  // A project made with the quick form opens it; Back shows it on the list.
  await page.goto(`${root}/campaigns`);
  await create(page, "campaign");
  await page.getByRole("dialog").locator("#qj-name").fill("Winter shelter");
  await save(page);
  await expect(page).toHaveURL(/\/campaigns\/[^/?]+$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/campaigns$/);
  await expect(listed(page, "Winter shelter")).toBeVisible();
  await listed(page, "Winter shelter").click();
  await expect(page).toHaveURL(/\/campaigns\/[^/?]+$/);
  await page.locator("[data-project-options]").filter({ visible: true }).click();
  const project = page.locator("[data-project-sheet]");
  await project.getByRole("button", { name: /^Archive project/ }).click();
  const archive = project.getByRole("button", { name: "Archive project", exact: true });
  const archiveUrl = "**/api/workspaces/*/campaigns/*/archive";
  await page.route(archiveUrl, (route) => route.abort("internetdisconnected"), { times: 1 });
  await archive.click();
  await expect(project.getByRole("alert")).toBeVisible();
  await expect(page.locator("[data-project-archived-note]")).toHaveCount(0);
  await archive.click();
  await expect(page.locator("[data-project-archived-note]")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/campaigns$/);
  await expect(listed(page, "Winter shelter")).toHaveCount(0);

  // Lists that keep their own rows: the new one appears under the sheet it was made from, and a typed search stays.
  await page.goto(`${root}/courses`);
  await create(page, "course");
  await page.getByRole("dialog").locator("#qs-title").fill("Serving well");
  await save(page);
  await expect(listed(page, "Serving well")).toBeVisible();

  await page.goto(`${root}/giving/gifts`);
  await create(page, "gift");
  const gift = page.getByRole("dialog");
  await gift.getByLabel("Currency").selectOption("RON");
  await gift.getByLabel("Amount").fill("150.00");
  await gift.getByRole("button", { name: "More details" }).click();
  await gift.getByLabel(/^Name/).fill("Maria Santos");
  await gift.getByLabel("Our ministry confirmed this gift outside Harvest.").check();
  await save(page);
  await expect(gift).toBeHidden();
  await expect(listed(page, "Maria Santos")).toBeVisible();

  await page.goto(`${root}/crm/tasks`);
  await create(page, "task");
  await page.getByRole("dialog").locator("#qn-task-title").fill("Call the volunteers");
  await save(page);
  await expect(listed(page, "Call the volunteers")).toBeVisible();
  const task = page.locator("main li", { hasText: "Call the volunteers" });
  await task.locator("[data-task-row-open]").click();
  const taskSheet = page.getByRole("dialog", { name: "Task" });
  await taskSheet.getByRole("button", { name: "Delete task" }).click();
  await expect(taskSheet).toBeHidden();
  await expect(task).toHaveCount(0);
});
