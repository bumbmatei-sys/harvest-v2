// Too long for one network: the line says which, "Split into a thread" is shown before it is applied and can be undone, and a network without threads
// gets the first part or everything, as chosen. On a computer and a phone. Fake provider only; nothing is sent.
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const releaseAfter = releaseSocialConnectionsAfterEach();
const long = "We gather on Sunday at ten for songs and prayer. ".repeat(8).trim();

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  for (const platform of ["twitter", "facebook"]) expect((await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` } })).status()).toBe(201);
  return tenant;
}
async function splitAndChoose(page: Page, scope: Locator) {
  await expect(scope.getByTestId("over-line")).toContainText("Too long for X");
  await scope.getByRole("button", { name: "Split into a thread" }).click();
  const preview = page.getByTestId("split-preview");
  await expect(preview).toContainText("1 of 2");
  await preview.getByRole("button", { name: "Keep it as it is" }).click();
  await expect(scope.getByTestId("over-line")).toBeVisible();
  await scope.getByRole("button", { name: "Split into a thread" }).click();
  await preview.getByRole("button", { name: "Use this thread" }).click();
  await expect(scope.getByTestId("over-line")).toHaveCount(0);
  await expect(scope.getByTestId("phone-thread-part")).toHaveCount(2);
  await scope.getByRole("button", { name: "Undo" }).click();
  await expect(scope.getByTestId("over-line")).toBeVisible();
  await scope.getByRole("button", { name: "Split into a thread" }).click();
  await preview.getByRole("button", { name: "Use this thread" }).click();
  const choice = scope.getByTestId("no-threads");
  await expect(choice).toContainText("Facebook has no threads.");
  await choice.getByRole("radio", { name: "Everything as one post" }).click();
  await expect(choice.getByRole("radio", { name: "Everything as one post" })).toBeChecked();
}

test("split into a thread on a computer: both networks get the right words", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/social/compose`);
  for (const platform of ["twitter", "facebook"]) await page.locator(`button[data-platform="${platform}"]`).click();
  await page.getByLabel("Post text").fill(long);
  await splitAndChoose(page, page.getByTestId("composer"));
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Save draft" }).click();
  await expect(page.getByTestId("composer-notice")).toContainText("Draft saved.");
  const drafts = (await (await page.request.get(`/api/workspaces/${tenant}/social/drafts?limit=5`)).json()).drafts as { id: string }[];
  const saved = (await (await page.request.get(`/api/workspaces/${tenant}/social/drafts/${drafts[0].id}`)).json()).draft.document as { content: string; thread: string[]; variants: { facebook: unknown } };
  expect(saved.thread).toHaveLength(1);
  expect(`${saved.content} ${saved.thread[0]}`).toBe(long);
  // "Everything as one post" is stored as the choice; the text is built from the thread when it is shown or sent.
  expect(saved.variants.facebook).toEqual({ mode: "same", wholeThread: true });
});

test("split into a thread on a phone", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/social/compose`);
  await page.getByRole("button", { name: /^Choose accounts/ }).click();
  for (const platform of ["twitter", "facebook"]) await page.locator(`[data-testid="phone-account-row"][data-platform="${platform}"]`).click();
  await page.getByTestId("phone-account-sheet").getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Post text").fill(long);
  await splitAndChoose(page, page.getByTestId("phone-composer"));
});
