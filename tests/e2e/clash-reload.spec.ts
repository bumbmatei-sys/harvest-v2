import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand } from "../../src/lib/email/blocks";

// Somebody else saved first: the screen says so and offers their version.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

async function ministry(page: Page) {
  await signIn(page, `clash-${randomUUID()}@example.invalid`);
  return ((await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()) as { tenantId: string }).tenantId;
}

test("the public page offers their version after a clash", async ({ page }) => {
  test.setTimeout(600_000);
  const tenant = await ministry(page);
  const fund = (await (await page.request.post(`/api/workspaces/${tenant}/fundraising`, { headers: { origin, "idempotency-key": randomUUID() }, data: { title: "Christmas outreach", goalCents: "500000", currency: "USD" } })).json()) as { id: string };
  const endpoint = `/api/workspaces/${tenant}/fundraising/${fund.id}/page`, slug = `clash-${Date.now().toString(36)}`;
  expect((await page.request.put(endpoint, { headers: { origin }, data: { slug, description: "First words", showAmount: true } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/giving/fundraising/${fund.id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const section = page.locator("[data-give-section]"), words = section.getByRole("textbox", { name: "Description" });
  await expect(words).toHaveValue("First words");
  expect((await page.request.put(endpoint, { headers: { origin }, data: { slug, description: "Their words", showAmount: true, version: 1 } })).ok()).toBe(true);
  await words.fill("My words");
  await section.getByRole("button", { name: "Save page" }).click();
  await expect(section.getByRole("alert")).toContainText("Someone else changed this page.");
  await section.getByRole("button", { name: "Load their version" }).click();
  await expect(words).toHaveValue("Their words");
});

test("the newsletter editor offers their version after a clash", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  test.setTimeout(600_000);
  const tenant = await ministry(page);
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
  const id = ((await (await page.request.post(api, { headers: { origin }, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } })).json()) as { id: string }).id;
  await page.route("**/newsletter/campaigns/*", async (route) => {
    if (route.request().method() === "PATCH") await route.fulfill({ status: 409, json: { error: "Changed elsewhere" } });
    else await route.continue();
  });
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const subject = page.locator("#nl-subject");
  await page.locator('[data-editor-row="mail"]').click();
  await subject.fill("My subject");
  const clash = page.locator("[data-save-conflict]").first();
  await expect(clash).toBeVisible();
  await page.evaluate(() => { (window as unknown as { before: boolean }).before = true; });
  page.on("dialog", (dialog) => void dialog.accept());
  // The subject sits in a drawer over the page: closed, the notice is there to be pressed.
  await page.keyboard.press("Escape");
  await clash.getByRole("button", { name: "Load their version" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { before?: boolean }).before ?? null).catch(() => "loading")).toBeNull();
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.locator('[data-editor-row="mail"]').click();
  await expect(subject).toHaveValue("Youth night");
});
