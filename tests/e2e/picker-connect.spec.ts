import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A picker never ends in "none yet" (founder, 23 Dec 2026). A sign-up form and a community cannot be made in a short drawer (privacy notice; publishing
// and listing), so their "New …" opens the full page in another tab and the picker reads its list again on return, keeping what was typed.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const campaign = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Autumn outreach", type: "conference" } })).json()).id as string;
  return { tenant, campaign, api: `/api/workspaces/${tenant}/campaigns/${campaign}/connect` };
}
/** Follows a "New …" link and closes the tab it opened. */
async function newInOtherTab(page: Page, path: RegExp) {
  const opened = page.waitForEvent("popup");
  await page.locator("[data-create-new]").click();
  const tab = await opened;
  await expect(tab).toHaveURL(path);
  await tab.close();
}

test("new link: a form made on the form page comes back chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, campaign, api } = await ministry(page);
  await page.goto(`/workspaces/${tenant}/connect/links`);
  await page.getByRole("button", { name: "New link" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[name="label"]').fill("Foyer poster");
  await newInOtherTab(page, new RegExp(`/campaigns/${campaign}/connect/forms$`));
  expect((await page.request.post(`${api}/forms`, { headers: { origin }, data: { name: "Visitor card", notice: "Synthetic notice", retentionDays: 1, purposes: ["account_communications"],
    definition: { kind: "connect-intake-v2", syntheticOnly: true, preferredName: false, followUpChannel: "email" } } })).status()).toBe(201);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(dialog.locator('select[name="formVersionId"] option:checked')).toContainText("Visitor card");
  await expect(dialog.locator('input[name="label"]')).toHaveValue("Foyer poster");
});

test("landing page: a community published in another tab comes back chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, campaign, api } = await ministry(page);
  const link = (await (await page.request.post(`${api}/links`, { headers: { origin }, data: { label: "Foyer", publicTitle: "Welcome", locale: "en", formVersionId: null } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/campaigns/${campaign}/connect/${link}/landing`);
  await page.getByLabel("Welcome heading (optional)", { exact: true }).fill("Welcome home");
  await newInOtherTab(page, new RegExp(`/workspaces/${tenant}/communities$`));
  const base = `/api/workspaces/${tenant}/communities`;
  const made = (await (await page.request.post(base, { headers: { origin }, data: { name: "Sunday Service", slug: `sunday-${randomUUID().slice(0, 8)}` } })).json()) as { id: string };
  let current = (await (await page.request.get(`${base}/${made.id}`)).json()) as { version: number };
  current = await (await page.request.patch(`${base}/${made.id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${base}/${made.id}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByLabel("Recommended community", { exact: true })).toHaveValue(made.id);
  await expect(page.getByLabel("Welcome heading (optional)", { exact: true })).toHaveValue("Welcome home");
});
