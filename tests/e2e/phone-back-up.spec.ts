import { expect, test } from "./helpers/test";
import { openRecordTab } from "./helpers/phone-menu";
import { origin, signIn } from "./helpers/session";

// The back arrow goes up (record, its list, then Home) and neither it nor the phone's own Back returns to a record just left. Synthetic data only.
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
  await page.getByPlaceholder("Write a note…").fill("Half a thought");
  await arrow.click();
  await expect(page.getByRole("alertdialog", { name: "Discard your changes?" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/crm/companies/${company}`));
});
