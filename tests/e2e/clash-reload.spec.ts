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
  // Said by the button that was pressed, not at the top of the card.
  await expect(section.getByRole("alert")).toBeInViewport();
  const question = page.getByRole("alertdialog", { name: "Load their version?" });
  await section.getByRole("button", { name: "Load their version" }).click();
  await expect(question).toContainText("What you changed here will be lost.");
  await question.getByRole("button", { name: "Keep mine" }).click();
  await expect(question).toBeHidden();
  await expect(words).toHaveValue("My words");
  await section.getByRole("button", { name: "Load their version" }).click();
  await question.getByRole("button", { name: "Load their version" }).click();
  await expect(words).toHaveValue("Their words");
});

test("the newsletter editor offers their version after a clash, also over an open drawer, and asks first", async ({ page }) => {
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
  const subject = page.locator("#nl-subject"), drawer = page.locator('[data-editor-drawer="mail"]');
  await page.locator('[data-editor-row="mail"]').click();
  await subject.fill("My subject");
  const button = drawer.getByRole("button", { name: "Load their version" });
  await expect(button).toBeVisible();
  await expect(page.getByText("Reload to continue")).toHaveCount(0);
  let browserAsked = 0;
  page.on("dialog", (dialog) => { browserAsked += 1; void dialog.accept(); });
  const question = page.getByRole("alertdialog", { name: "Load their version?" });
  await button.click();
  await question.getByRole("button", { name: "Keep mine" }).click();
  await expect(subject).toHaveValue("My subject");
  await page.evaluate(() => { (window as unknown as { before: boolean }).before = true; });
  await button.click();
  await question.getByRole("button", { name: "Load their version" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { before?: boolean }).before ?? null).catch(() => "loading")).toBeNull();
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.locator('[data-editor-row="mail"]').click();
  await expect(subject).toHaveValue("Youth night");
  expect(browserAsked, "the question was asked once, by the page itself").toBe(0);
});
