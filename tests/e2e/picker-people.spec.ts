import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A picker never ends in "none yet" (founder, 23 Dec 2026): adding a person to a newsletter list starts with "New person", and a form's owner with
// "Invite member". The inbox's person and project pickers are covered in inbox-quick-actions.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

async function ministry(page: Page) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
}

test("add to a list: New person saves them, and the list says why they were not added", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/newsletter/audience`);
  await page.getByRole("button", { name: "New list" }).click();
  await page.getByLabel("List name").fill("Weekly");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/newsletter\/audience\/list\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "Add people" }).click();
  await page.getByPlaceholder("Search people").fill("Ruth Newcomer");
  await page.locator("[data-create-new]").click();
  const drawer = page.getByRole("dialog", { name: "New person" });
  await expect(drawer.getByLabel("Name")).toHaveValue("Ruth Newcomer");
  await drawer.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("Ruth Newcomer is saved in People but not on this list.")).toBeVisible();
});

test("form owner: Invite member opens from the picker", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  const made = await page.request.post(`/api/workspaces/${tenant}/crm/forms`, { headers: { origin }, data: { template: null, destination: null } });
  expect(made.status(), await made.text()).toBe(201);
  await page.goto(`/workspaces/${tenant}/crm/forms/${(await made.json()).id}`);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("combobox", { name: "Owner" }).click();
  await page.locator("[data-create-new]").click();
  await expect(page.getByRole("dialog", { name: /Invite/ })).toBeVisible();
});
