// No dead ends on the social screens: connect an account over the screen, write the missing post and come back, make a schedule from the picker.
// Fake provider and synthetic data only; nothing is sent.
import { expect as base, test } from "./helpers/test";
import { adsSynced } from "./helpers/ads";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const releaseAfter = releaseSocialConnectionsAfterEach();

test("Auto-DM and ads lead to a new post and back with nothing lost, the schedule picker makes a schedule, and accounts connect over the screen", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const root = `/workspaces/${tenant}/social`, api = `/api/workspaces/${tenant}/social`;

  // No account: the way to connect opens over the screen, and the screen picks the account up when it closes.
  await page.goto(`${root}/auto-dm`);
  await page.getByRole("main").getByRole("link", { name: "Social accounts" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`${root}/auto-dm`);
  expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).status()).toBe(201);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "New rule" }).first()).toBeVisible();

  // A rule on a Harvest post with no post yet.
  await page.getByRole("link", { name: "New rule" }).first().click();
  await page.getByLabel("Rule name").fill("Prayer night guide");
  await page.getByLabel("Keywords", { exact: true }).fill("guide");
  await page.getByLabel("Keywords", { exact: true }).press("Enter");
  await page.getByText("A Harvest post", { exact: true }).click();
  await expect(page.getByTestId("no-posts")).toBeVisible();
  await page.getByRole("button", { name: "New post" }).click();
  await expect(page.getByTestId("composer-back")).toContainText("Writing for your Auto-DM rule.");
  // Going back without writing keeps the rule.
  await page.getByRole("link", { name: "Back to the rule" }).click();
  await expect(page.getByLabel("Rule name")).toHaveValue("Prayer night guide");
  await expect(page.getByRole("button", { name: "Remove guide" })).toBeVisible();

  // Writing it: the account is already picked; the picker makes a schedule; after scheduling the rule has the post.
  await page.getByRole("button", { name: "New post" }).click();
  await page.getByLabel("Post text").fill("Prayer night is on Friday.");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await page.getByRole("radio", { name: "Next free slot" }).click();
  await page.getByRole("button", { name: "New schedule" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Weekly");
  await page.getByRole("dialog").last().getByRole("button", { name: "Save", exact: false }).click();
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Schedule" })).toHaveValue(/.+/);
  await page.getByRole("dialog").getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/auto-dm/new\\?post=`));
  await expect(page.getByLabel("Rule name")).toHaveValue("Prayer night guide");
  await expect(page.getByTestId("step-trigger").getByRole("combobox", { name: "A Harvest post" })).toHaveValue(/[0-9a-f-]{36}/);

  // Boost with nothing to boost: write a post, and the ad is still there on the way back.
  await page.route("**/boostable-posts**", (route) => route.fulfill({ json: { posts: [] } }));
  await adsSynced(page, tenant); // finds the ad accounts through the connected account
  await page.goto(`${root}/ads/new?mode=boost`);
  await page.getByLabel("Name", { exact: true }).fill("Boost Sunday");
  const account = page.locator("#ads-account");
  if (!(await account.inputValue())) await account.selectOption({ index: 1 });
  await page.getByRole("button", { name: "New post" }).click();
  await expect(page.getByTestId("composer-back")).toContainText("Writing a post to boost.");
  await page.getByRole("link", { name: "Back to the ad" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Boost Sunday");
});

test("on a phone: the composer says where it goes back to and its schedule sheet makes a schedule", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  expect((await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).status()).toBe(201);

  await page.goto(`/workspaces/${tenant}/social/compose?back=ad`);
  await expect(page.getByTestId("composer-back").getByRole("link", { name: "Back to the ad" })).toBeVisible();
  // An address in the link is never followed: only the fixed codes are known.
  await page.goto(`/workspaces/${tenant}/social/compose?back=https://example.test/`);
  await expect(page.getByLabel("Post text")).toBeVisible();
  await expect(page.getByTestId("composer-back")).toHaveCount(0);

  await page.getByRole("button", { name: /^Choose accounts/ }).click();
  await page.locator('[data-testid="phone-account-row"][data-platform="facebook"]').click();
  await page.getByTestId("phone-account-sheet").getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Post text").fill("Choir practice moves to Thursday.");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await page.getByTestId("phone-schedule-menu").click();
  await page.getByRole("menuitem", { name: "New schedule" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Weekly");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByTestId("phone-schedule-menu")).toContainText("Weekly");
});
