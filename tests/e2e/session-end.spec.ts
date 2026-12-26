import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// One shared clean-up for every way a session ends (docs/plans/while-working.md: A5, A6, A7, B4, D2).
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const expect = baseExpect.configure({ timeout: 30_000 });
const headers = { origin };

const personal = ["ads-create-draft:t", "harvest:crm-forms:t", "harvest.social.return.t.ad", "harvest-chat-drafts:p:c"];
const leaveThings = (page: Page) => page.evaluate(async (keys) => {
  for (const key of keys) (key.startsWith("harvest.") || key.startsWith("harvest-chat") ? sessionStorage : localStorage).setItem(key, "x");
  await caches.open("harvest-downloads-someone");
}, personal);
const left = (page: Page) => page.evaluate((keys) => keys.filter((key) => localStorage.getItem(key) ?? sessionStorage.getItem(key)), personal);

test("a session that ends keeps a person's things for them and clears them for the next person", async ({ page }) => {
  test.setTimeout(600_000);
  const first = await signIn(page);
  await page.goto("/account/profile", { timeout: 180_000 });
  await expect(page.locator("#account-name")).toBeEnabled({ timeout: 180_000 });
  await leaveThings(page);
  const mine = await page.context().cookies();
  // It ends by itself; the same person comes back.
  await page.context().clearCookies();
  await page.context().addCookies(mine);
  await page.reload();
  await expect(page.locator("#account-name")).toBeEnabled();
  expect(await left(page)).toEqual(personal);
  // It ends and someone else signs in.
  await page.context().clearCookies();
  const second = await signIn(page);
  expect(second).not.toBe(first);
  await page.goto("/account/profile");
  await expect(page.locator("#account-name")).toBeEnabled();
  await expect.poll(() => left(page)).toEqual([]);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("harvest-downloads-")))).toEqual([]);
});

test("after a session ends, sign-in is a new page and Back shows nothing kept from before", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Hill Church ${Date.now().toString(36)}`, audience: "church" } })).json()).tenantId as string;
  await page.request.post(`/api/workspaces/${tenant}/companies`, { headers, data: { name: "Hope Church", domain: "" } });
  await page.goto(`/workspaces/${tenant}/crm/companies`, { timeout: 180_000 });
  await expect(page.getByText("Hope Church").locator("visible=true").first()).toBeVisible({ timeout: 180_000 });
  await page.context().clearCookies();
  // Moving on inside the app: the server sends the person to sign in.
  await page.locator(`a[href="/workspaces/${tenant}/crm/people"]`).first().click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.locator("#sign-in-email")).toBeEnabled({ timeout: 180_000 });
  await page.goBack();
  await expect(page.getByText("Hope Church").locator("visible=true")).toHaveCount(0);
});

test("deleting the account removes what this device kept for it", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  await page.goto("/account/delete", { timeout: 180_000 });
  const confirm = page.locator("#delete-confirm");
  await expect(confirm).toBeEnabled({ timeout: 180_000 });
  await leaveThings(page);
  await confirm.fill("DELETE");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("status").filter({ hasText: /deleted/i })).toBeVisible();
  expect(await left(page)).toEqual([]);
  expect(await page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("harvest-downloads-")))).toEqual([]);
});
