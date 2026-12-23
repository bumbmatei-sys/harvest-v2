import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A picker never ends in "none yet" (founder, 23 Dec 2026): the Docs template list, the community intro category and the sermon notes picker each make
// the missing thing on the spot and come back with it.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

async function ministry(page: Page) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
}
async function community(page: Page, tenant: string) {
  const data = { name: "Sunday Service", slug: `sunday-${randomUUID().slice(0, 8)}` };
  return (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data })).json()) as { id: string };
}

test("docs templates: an empty ministry list starts with New template", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  const doc = (await (await page.request.post(`/api/workspaces/${tenant}/docs`, { headers: { origin }, data: { title: "Order of service" } })).json()) as { id: string };
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`);
  await page.getByRole("button", { name: "Templates" }).click();
  const panel = page.getByRole("complementary", { name: "Templates" });
  await panel.getByRole("button", { name: "New template" }).click();
  const dialog = page.getByRole("dialog", { name: "Save as template" });
  await dialog.locator("#tpl-name").fill("Sunday order");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.locator("[data-template]").filter({ hasText: "Sunday order" })).toBeVisible();
});

test("community intro category: a category is made from the picker and chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  const made = await community(page, tenant);
  await page.goto(`/workspaces/${tenant}/communities/${made.id}/edit`);
  await page.getByRole("navigation", { name: "Community setup" }).getByRole("button", { name: /^People/ }).click();
  const picker = page.locator("#community-intro-category");
  await picker.click();
  await page.locator("[data-create-new]").click();
  const dialog = page.getByRole("dialog", { name: "New category" });
  await dialog.getByLabel("Category name").fill("Say hello");
  await dialog.getByRole("button", { name: "Create category" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(picker).toContainText("Say hello");
});

test("sermon notes: a blank document is made from the picker and chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page);
  const made = await community(page, tenant);
  let current = (await (await page.request.get(`/api/workspaces/${tenant}/communities/${made.id}`)).json()) as { version: number; slug: string };
  current = await (await page.request.patch(`/api/workspaces/${tenant}/communities/${made.id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`/api/workspaces/${tenant}/communities/${made.id}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  expect((await page.request.post(`/api/communities/${current.slug}/live`, { headers: { origin }, data: { title: "Sunday worship", videoUrl: "https://youtu.be/aBcDeFgHiJ1", scheduledStart: new Date(Date.now() + 3600_000).toISOString(), state: "scheduled", version: 0 } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/communities/${made.id}/edit`);
  await page.getByRole("navigation", { name: "Community setup" }).getByRole("button", { name: /^Live/ }).click();
  await page.getByRole("list", { name: "Live streams" }).getByRole("button").first().click();
  const field = page.locator("[data-live-notes-field]");
  await field.getByRole("button", { name: "Choose document", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Choose sermon notes" });
  await dialog.locator("[data-create-new]").click();
  await dialog.getByRole("button", { name: "Use as notes" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(field.locator("[data-live-notes-doc]")).toHaveText("Untitled document");
});
