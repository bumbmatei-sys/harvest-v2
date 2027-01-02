import { randomUUID } from "node:crypto";
import { expect as check, test, type Page } from "./helpers/test";
import { database, seedPlans } from "./helpers/reading-plans";
import { origin, signIn } from "./helpers/session";

// Readiness fixes (26 Dec): the Tasks default, the shade behind a menu sheet, and nothing failing silently.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };

const post = async (page: Page, url: string, data: unknown) => {
  const response = await page.request.post(url, { headers, data });
  expect(response.ok(), `POST ${url} ${response.status()}`).toBe(true);
  return response.json() as Promise<Record<string, unknown>>;
};
const ministry = async (page: Page) => (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).tenantId as string;
const failed = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });
/** Makes the address fail until `heal` is called. */
async function broken(page: Page, pattern: string, method = "POST") {
  let fail = true;
  await page.route(pattern, (route) => fail && route.request().method() === method ? route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"synthetic"}' }) : route.continue());
  return () => { fail = false; };
}

test("Tasks opens on everyone's tasks, unassigned too; Mine keeps only your own", async ({ page }) => {
  await signIn(page);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}/crm/tasks`;
  const me = ((await (await page.request.get(api)).json()) as { members: { id: string }[] }).members[0]!.id;
  await post(page, api, { title: "Synthetic mine", assigneeUserId: me });
  await post(page, api, { title: "Synthetic nobody's" });
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(page.getByText("Synthetic nobody's")).toBeVisible();
  await expect(page.getByText("Synthetic mine")).toBeVisible();
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await expect(page).toHaveURL(/assignee=me/);
  await expect(page.getByText("Synthetic nobody's")).toHaveCount(0);
  await expect(page.getByText("Synthetic mine")).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByText("Synthetic nobody's")).toBeVisible();
});

test("the dock: unread asked at opening, after the inbox and on return, not on every page; a failed pin goes back", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = await ministry(page), root = `/workspaces/${tenant}`, dock = page.locator("[data-app-dock]").first();
  let asked = 0;
  page.on("request", (request) => { if (request.url().endsWith(`/api/workspaces/${tenant}/home/unread`)) asked++; });
  await page.goto(`${root}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect.poll(() => asked).toBe(1);
  await dock.getByRole("link", { name: "People" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people`));
  await dock.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/home`));
  expect(asked).toBe(1);
  await dock.getByRole("link", { name: "Inbox" }).click();
  await expect(dock.getByRole("link", { name: /^Inbox/ })).toHaveAttribute("aria-current", "page");
  await dock.getByRole("link", { name: "Home" }).click();
  await expect.poll(() => asked).toBe(2);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => asked).toBe(3);

  const heal = await broken(page, "**/home-layout/favorites", "PUT");
  await dock.getByRole("button", { name: "Open applications" }).click();
  await page.locator("[data-app-edit]").click();
  await page.locator("[data-app-favorites]").click();
  const docs = page.locator("[data-app-favorites-sheet]").getByRole("checkbox", { name: "Docs" });
  await expect(docs).toHaveAttribute("aria-checked", "false");
  await docs.click();
  await expect(failed(page, "Your pinned apps were not saved.")).toBeVisible();
  await expect(docs).toHaveAttribute("aria-checked", "false");
  heal();
  await failed(page, "Your pinned apps were not saved.").getByRole("button", { name: "Try again" }).click();
  await expect(docs).toHaveAttribute("aria-checked", "true");
});

test("a community: a like, a reply and mark all read that fail say so", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = await ministry(page), slug = `ready-${randomUUID().slice(0, 8)}`;
  const community = await post(page, `/api/workspaces/${tenant}/communities`, { name: "Neighbours", slug }) as { id: string };
  await database((admin) => admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true where id = $1", [community.id]));
  const categories = (await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}/categories`)).json()) as { id: string }[];
  await post(page, `/api/communities/${slug}/join`, { rulesVersion: 0, adult: true });
  const made = await post(page, `/api/communities/${slug}/posts`, { categoryId: categories[0]!.id, title: "Prayer meeting", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] }, videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false }) as { id: string };
  const friend = await (await browser.newContext({ baseURL: origin })).newPage();
  await signIn(friend);
  await post(friend, `/api/communities/${slug}/join`, { rulesVersion: 0, adult: true });
  await post(friend, `/api/communities/${slug}/posts/${made.id}/comments`, { body: "Count me in" });

  // The list: the heart stays as it was, with a line and Try again.
  const likes = await broken(page, `**/api/communities/${slug}/likes`);
  await page.goto(`/communities/${slug}/forum`);
  const card = page.locator("[data-phone-post]").first(), heart = card.getByRole("button", { name: /^Like/ });
  await heart.click();
  await expect(failed(page, "Your like was not saved.")).toBeVisible();
  await expect(heart).toHaveAttribute("aria-pressed", "false");

  await page.goto(`/communities/${slug}/posts/${made.id}`);
  await page.locator(".cp-postfoot button").first().click();
  await expect(failed(page, "Your like was not saved.")).toBeVisible();
  likes();
  await failed(page, "Your like was not saved.").getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".cp-postfoot button").first()).toHaveAttribute("aria-pressed", "true");

  const reply = await broken(page, `**/api/communities/${slug}/posts/${made.id}/comments`);
  const field = page.locator("#cp-comment");
  await field.fill("Synthetic reply");
  await field.press("Enter");
  await expect(failed(page, "Your reply was not sent.")).toBeVisible();
  await expect(field).toHaveValue("Synthetic reply");
  // Tried again while it still fails: the line must still be there once the earlier one has gone, never a silent failure.
  const refusedAgain = page.waitForResponse((response) => response.url().endsWith(`/posts/${made.id}/comments`) && response.request().method() === "POST");
  await failed(page, "Your reply was not sent.").getByRole("button", { name: "Try again" }).click();
  await refusedAgain;
  await page.waitForTimeout(1_000);
  await expect(failed(page, "Your reply was not sent.")).toBeVisible();
  reply();
  // Words written after the failure are what "Try again" sends: the old ones are not posted over them.
  await field.fill("Synthetic reply, and more");
  await failed(page, "Your reply was not sent.").getByRole("button", { name: "Try again" }).click();
  await expect(field).toHaveValue("");
  await expect(page.locator("p.cp-p").getByText("Synthetic reply, and more", { exact: true })).toBeVisible();
  await expect(page.locator("p.cp-p").getByText("Synthetic reply", { exact: true })).toHaveCount(0);

  // Sent again from the field: the line goes, so nothing can post it a second time.
  const again = await broken(page, `**/api/communities/${slug}/posts/${made.id}/comments`);
  await field.fill("Second synthetic reply");
  // The line from the first failure is still fading: wait it out, then wait for this attempt's own answer, so the next Enter is not pressed while it is on its way.
  await expect(failed(page, "Your reply was not sent.")).toHaveCount(0);
  const refused = page.waitForResponse((response) => response.url().endsWith(`/posts/${made.id}/comments`) && response.request().method() === "POST");
  await field.press("Enter");
  await refused;
  await expect(failed(page, "Your reply was not sent.")).toBeVisible();
  again();
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(failed(page, "Your reply was not sent.")).toHaveCount(0);
  await expect(page.locator("p.cp-p").getByText("Second synthetic reply", { exact: true })).toHaveCount(1);

  const read = await broken(page, `**/api/communities/${slug}/notifications/read`);
  await page.locator("[data-community-menu]").filter({ visible: true }).click();
  await page.getByRole("button", { name: /^Activity/ }).click();
  const all = page.getByRole("button", { name: "Mark all read" });
  await all.click();
  await expect(failed(page, "The notifications were not marked as read.")).toBeVisible();
  await expect(all).toBeEnabled();
  read();
  await failed(page, "The notifications were not marked as read.").getByRole("button", { name: "Try again" }).click();
  await expect(all).toBeDisabled();
});

test("a sign-out that fails says the person is still signed in", async ({ page }) => {
  await signIn(page);
  const heal = await broken(page, "**/api/auth/sign-out");
  await page.goto("/account/saved?settings=home");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(failed(page, "You are still signed in.")).toBeVisible();
  // The computer's rail says the same.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/account/saved");
  await page.locator("[data-rail-sign-out]").click();
  await expect(failed(page, "You are still signed in.")).toBeVisible();
  heal();
  await failed(page, "You are still signed in.").getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/resources\/start/);
});

test("phone, ministry app: a sign-out that fails says so in front of the account drawer", async ({ page }) => {
  await signIn(page);
  const tenant = await ministry(page);
  const heal = await broken(page, "**/api/auth/sign-out");
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.locator("[data-phone-header-row] [data-phone-account]").click();
  await page.locator("[data-phone-account-sheet]").getByRole("button", { name: "Sign out" }).click();
  await expect(failed(page, "You are still signed in.")).toBeVisible();
  heal();
  // The line can be pressed with the drawer still open.
  await failed(page, "You are still signed in.").getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test("reading settings the device will not keep say so", async ({ page }) => {
  test.setTimeout(240_000);
  const mark = randomUUID().slice(0, 4), planId = (await seedPlans(mark))["Peace in the storm"];
  await signIn(page);
  await page.goto(`/bible/plans/${planId}/start`);
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page).toHaveURL(new RegExp(`/bible/plans/${planId}/overview$`));
  await page.goto(`/bible/plans/${planId}/read?day=1`);
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Text settings" }).click();
  await page.evaluate(() => {
    const keep = Storage.prototype.setItem;
    (window as unknown as { heal: () => void }).heal = () => { Storage.prototype.setItem = keep; };
    Storage.prototype.setItem = () => { throw new Error("full"); };
  });
  await page.locator("[data-size-up]").click();
  await expect(failed(page, "Your reading settings were not saved.")).toBeVisible();
  await page.evaluate(() => (window as unknown as { heal: () => void }).heal());
  await failed(page, "Your reading settings were not saved.").getByRole("button", { name: "Try again" }).click();
  await expect(failed(page, "Your reading settings were not saved.")).toHaveCount(0);
});

test("the shade behind a menu sheet covers the whole screen", async ({ page }) => {
  await signIn(page);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}/newsletter`;
  const audience = (await post(page, `${api}/audiences`, { name: "Everyone" }) as { id: string }).id;
  await post(page, `${api}/lists`, { audienceId: audience, name: "Synthetic list" });
  await page.goto(`/workspaces/${tenant}/newsletter/audience`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  // On a phone a list's actions sit at the end of the chip row once the list is open.
  await page.locator("[data-audience-chips]").getByRole("link", { name: /^Synthetic list/ }).click();
  await page.getByRole("button", { name: /^Actions for Synthetic list/ }).click();
  const shade = page.locator("[data-sheet-menu] [data-slot=phone-sheet-overlay]");
  await expect(shade).toBeVisible();
  expect(await shade.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
});
