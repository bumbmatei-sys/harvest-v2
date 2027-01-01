import { expect, test } from "./helpers/test";
import { openRecordTab } from "./helpers/phone-menu";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { origin, signIn } from "./helpers/session";

// The back arrow goes up (record, its list, then Home) and neither it nor the phone's own Back returns to a record just left. Synthetic data only.
const releaseAfter = releaseSocialConnectionsAfterEach();

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test("a record's arrow leads to its list, and Back from there never returns to the record", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const hydrated = () => expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });
  const at = (path: string) => expect(page).toHaveURL(new RegExp(`${path}(\\?[^/]*)?$`), { timeout: 90_000 });
  const arrow = page.locator("[data-phone-back]");
  const project = (await (await page.request.post(`/api${root}/campaigns`, { headers: { origin, "Idempotency-Key": "up-1" }, data: { name: "Harvest supper", type: "conference" } })).json()).id as string;
  const record = `${root}/campaigns/${project}`;

  // Home, the list, the record: up is the list the person came from.
  await page.goto(`${root}/home`, { timeout: 120_000 });
  await hydrated();
  await page.goto(`${root}/campaigns`, { timeout: 120_000 });
  await hydrated();
  await page.locator(`a[href="${record}"]`).filter({ visible: true }).first().click();
  await at(record);
  await arrow.click();
  await at(`${root}/campaigns`);
  // The list is a top page with no arrow; the phone's own Back from it goes to Home, not to the record.
  await expect(arrow).toHaveCount(0);
  await page.goBack();
  await at(`${root}/home`);

  // A record opened on its own (a link, or the end of a create form): the arrow takes its place with the list, so the phone's Back cannot return to it.
  await page.goto(record, { timeout: 120_000 });
  await hydrated();
  await arrow.click();
  await at(`${root}/campaigns`);
  await page.goBack();
  await expect(page).not.toHaveURL(new RegExp(record));

  // A half-typed note is not lost: opened from Home, the company's arrow has no list under it, so it replaces, and still asks first.
  const company = (await (await page.request.post(`/api${root}/companies`, { headers: { origin }, data: { name: "Synthetic Hope Chapel" } })).json()).id as string;
  await page.goto(`${root}/home`, { timeout: 120_000 });
  await hydrated();
  await page.goto(`${root}/crm/companies/${company}`, { timeout: 120_000 });
  await hydrated();
  await openRecordTab(page, "Activity");
  await page.getByPlaceholder("Write a note…").filter({ visible: true }).first().fill("Half a thought");
  await arrow.click();
  await expect(page.getByRole("alertdialog", { name: "Discard your changes?" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/crm/companies/${company}`));

  // A settings page has no page above its address: up is its section, not Home.
  await page.goto(`${root}/crm/settings/fields`, { timeout: 120_000 });
  await hydrated();
  await arrow.click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people$`), { timeout: 90_000 });
});

// Leaving what is not saved yet: once left, the phone's Back does not bring it back.
test("after leaving a draft or a changed form, Back does not return to it", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const hydrated = () => expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });
  const back = page.getByRole("link", { name: "Back", exact: true }).filter({ visible: true });

  const draft = (await (await page.request.post(`/api${root}/campaigns/drafts`, { headers: { origin, "Idempotency-Key": "up-draft" }, data: { type: "conference" } })).json()).id as string;
  await page.goto(`${root}/home`, { timeout: 120_000 });
  await hydrated();
  await page.goto(`${root}/campaigns/drafts/${draft}`, { timeout: 120_000 });
  await hydrated();
  await page.getByRole("textbox", { name: "Project Name" }).fill("Harvest supper");
  await back.click();
  await expect(page).toHaveURL(new RegExp(`${root}/campaigns/drafts$`), { timeout: 90_000 });
  await page.goBack();
  await expect(page).not.toHaveURL(new RegExp(draft));

  const form = (await (await page.request.post(`/api${root}/crm/forms`, { headers: { origin }, data: { template: "prayer", destination: { type: "people" } } })).json()).id as string;
  await page.goto(`${root}/crm/forms`, { timeout: 120_000 });
  await hydrated();
  // Opened from the list inside the app, as a person does.
  await page.locator(`a[href="${root}/crm/forms/${form}"]`).filter({ visible: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Form title" })).toBeVisible({ timeout: 90_000 });
  // The save never arrives, so the change is still unsaved when the arrow is pressed.
  await page.route(`**/crm/forms/${form}`, (route) => route.request().method() === "GET" ? route.continue() : route.abort());
  await page.getByRole("textbox", { name: "Form title" }).fill("Half a change");
  await page.locator("[data-phone-back]").click();
  await page.getByRole("alertdialog", { name: "Leave this form?" }).getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/forms$`), { timeout: 90_000 });
  await page.goBack();
  await expect(page).not.toHaveURL(new RegExp(form));
});

test("a typed post, the arrow, then Back: the composer does not return", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const root = `/workspaces/${tenant}`;
  expect((await page.request.post(`/api${root}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).status()).toBe(201);
  await page.goto(`${root}/social/publish`, { timeout: 120_000 });
  await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });
  await page.locator(`a[href^="${root}/social/compose"]`).filter({ visible: true }).first().click();
  const composer = page.getByTestId("phone-composer");
  await composer.getByLabel("Post text").fill("Sunday at ten");
  await composer.getByRole("link", { name: "Close" }).click();
  await expect(composer).toHaveCount(0, { timeout: 90_000 });
  await page.goBack();
  await expect(page).not.toHaveURL(/social\/compose/);
});
