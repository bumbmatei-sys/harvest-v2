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
  // Wait for the accounts panel itself: the screen behind reads again when that panel goes away.
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Connect/ }).first()).toBeVisible();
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
  await page.getByRole("button", { name: "Back to the rule" }).click();
  await expect(page.getByLabel("Rule name")).toHaveValue("Prayer night guide");
  await expect(page.getByRole("button", { name: "Remove guide" })).toBeVisible();

  // Writing it: the account is already picked; the picker makes a schedule; after scheduling the rule has the post.
  await page.getByRole("button", { name: "New post" }).click();
  await page.getByLabel("Post text").fill("Prayer night is on Friday.");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await page.getByRole("radio", { name: /Next available slot/ }).click();
  await page.getByTestId("phone-schedule-menu").click();
  await page.getByRole("menuitem", { name: "New schedule" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Weekly");
  await page.getByRole("dialog").last().getByRole("button", { name: "Save", exact: false }).click();
  await expect(page.getByTestId("phone-schedule-menu")).toHaveText("Weekly");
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
  await page.getByRole("button", { name: "Back to the ad" }).click();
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
  await expect(page.getByTestId("composer-back").getByRole("button", { name: "Back to the ad" })).toBeVisible();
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

test("set-aside work stays safe: a colleague's newer rule is not overwritten, nothing gets wider, a half-written post is kept, and failures say so", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Harbour Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const root = `/workspaces/${tenant}/social`, api = `/api/workspaces/${tenant}/social`;
  const account = (await (await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).json()).connection.id as string;
  const rule = { name: "Guide", trigger: "comment", postId: null, postRef: null, entryKey: null, match: { mode: "word", caseSensitive: false, keywords: ["guide"], exclude: [], stop: [] },
    response: { text: "First text", publicReply: null, fileId: null, quickReplies: [], followup: null }, purpose: "service", serviceOnly: true, cooldownMinutes: 1440, recipientDaily: 1, ruleDaily: 50, hours: "skip", handoffUserId: null };
  const created = (await (await page.request.post(`${api}/auto-dm`, { headers: { origin }, data: { connectionId: account, rule } })).json()).rule as { id: string; version: number };

  // The list of posts that cannot be loaded says so, and the choice stays a Harvest post: choosing the empty line never widens the rule to any post.
  let fail = true;
  await page.route("**/social/planner?**", (route) => fail ? route.fulfill({ status: 500, json: {} }) : route.continue());
  await page.goto(`${root}/auto-dm/${created.id}`);
  await page.getByText("A Harvest post", { exact: true }).click();
  await expect(page.getByTestId("posts-failed")).toContainText("couldn’t be loaded");
  await expect(page.getByTestId("no-posts")).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("no-posts")).toBeVisible();
  await expect(page.getByTestId("review-missing")).toContainText("Trigger");

  // Set aside for a new post; meanwhile a colleague saves a newer reply.
  await page.getByText("Any post", { exact: false }).first().click();
  await page.getByLabel("Rule name").fill("My guide");
  await page.getByText("A Harvest post", { exact: true }).click();
  await page.getByRole("button", { name: "New post" }).click();
  await page.getByLabel("Post text").fill("Half a thought about Friday");
  const edited = await page.request.patch(`${api}/auto-dm/${created.id}`, { headers: { origin }, data: { action: "edit", version: created.version, rule: { ...rule, response: { ...rule.response, text: "Colleague text" } } } });
  expect(edited.status(), await edited.text()).toBe(200);
  // Going back keeps the half-written post as a draft.
  await page.getByRole("button", { name: "Back to the rule" }).click();
  await expect(page).toHaveURL(new RegExp(`/auto-dm/${created.id}`));
  const drafts = (await (await page.request.get(`${api}/drafts?limit=10`)).json()).drafts as { summary: string }[];
  expect(drafts.map((draft) => draft.summary)).toContain("Half a thought about Friday");
  await expect(page.getByLabel("Rule name")).toHaveValue("My guide");
  // Saving the older work is refused with the normal conflict message; the colleague's reply stands.
  await page.getByText("Any post", { exact: false }).first().click();
  await page.getByTestId("save-rule").click();
  await expect(page.getByTestId("editor-error")).toContainText("This record changed.");
  const stored = ((await (await page.request.get(`${api}/auto-dm`)).json()).rules as { id: string; name: string; response: { text: string } }[]).find((entry) => entry.id === created.id)!;
  expect(stored.response.text).toBe("Colleague text");
  expect(stored.name).toBe("Guide");

  // A re-read that fails after Settings leaves the editor and its words alone.
  await page.route("**/social/auto-dm", (route) => route.fulfill({ status: 500, json: {} }));
  await page.evaluate(() => window.dispatchEvent(new Event("harvest-social-accounts")));
  await expect(page.getByLabel("Rule name")).toHaveValue("My guide");
  await expect(page.getByTestId("rule-editor")).toBeVisible();
});
