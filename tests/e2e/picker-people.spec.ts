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

// Typing a little, waiting, typing a little more, waiting: the list marks its first row, the "New …" or "Create …" one, on every typed letter, and the
// first person or record must be the marked one again once the search has settled. Returns the rows without that one.
async function typeOn(page: Page, placeholder: string, text: string) {
  const search = page.getByPlaceholder(placeholder), rows = page.locator("[cmdk-item]:not([data-create-new])");
  // The pointer rests on the search, not on a row.
  await search.hover();
  const answered = page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === text);
  await search.fill(text);
  await answered;
  await expect(page.locator("[cmdk-list]").filter({ visible: true })).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("[data-create-new]")).toHaveAttribute("aria-selected", "false");
  await expect(rows.first()).toHaveAttribute("aria-selected", "true");
  return rows;
}

test("typing on and pressing Enter takes the person or organization, never the New or Create row; pointing marks a row", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}`;
  const add = async (path: string, name: string) => {
    const made = await page.request.post(`${api}/${path}`, { headers: { origin }, data: { name } });
    expect(made.status(), await made.text()).toBe(201);
    return (await made.json()).id as string;
  };
  const daniel = await add("contacts", "Daniel Grant");
  await add("contacts", "Dana White"); await add("companies", "Northgate Fellowship");

  // "New person" above the people: Daniel is taken, and refused for want of a newsletter consent, not made again.
  await page.goto(`/workspaces/${tenant}/newsletter/audience`);
  await page.getByRole("button", { name: "New list" }).click();
  await page.getByLabel("List name").fill("Weekly");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/newsletter\/audience\/list\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "Add people" }).click();
  // Both people match "Da" and "Dan": the one pointed at is marked, also when it was in the list before the search.
  for (const text of ["Da", "Dan"]) {
    const rows = await typeOn(page, "Search people", text);
    await expect(rows).toHaveCount(2);
    await rows.nth(1).hover();
    await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(rows.first()).toHaveAttribute("aria-selected", "false");
    await page.locator("[data-create-new]").hover();
    await expect(page.locator("[data-create-new]")).toHaveAttribute("aria-selected", "true");
  }
  // Closed with "New person" marked and opened again, the first person is the marked one.
  await page.keyboard.press("Escape");
  await expect(page.getByPlaceholder("Search people")).toBeHidden();
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.locator("[cmdk-list]").filter({ visible: true })).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("[cmdk-item]:not([data-create-new])").first()).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-create-new]")).toHaveAttribute("aria-selected", "false");
  await expect(await typeOn(page, "Search people", "Daniel")).toHaveText(["Daniel Grant"]);
  await page.getByPlaceholder("Search people").press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "No recorded newsletter consent." })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "New person" })).toBeHidden();

  // "Create organization" above the organizations saves at once, so a duplicate would be there for good.
  await page.goto(`/workspaces/${tenant}/crm/people/${daniel}`);
  await page.getByRole("button", { name: "Link organization" }).click();
  for (const text of ["No", "North"]) await expect(await typeOn(page, "Search organizations", text)).toHaveText(["Northgate Fellowship"]);
  await page.getByPlaceholder("Search organizations").press("Enter");
  await expect(page.getByRole("button", { name: "Actions for Northgate Fellowship" })).toBeVisible();
  const companies = await (await page.request.get(`${api}/companies`)).json() as { rows: { name: string }[] };
  expect(companies.rows.map((row) => row.name)).toEqual(["Northgate Fellowship"]);
});
