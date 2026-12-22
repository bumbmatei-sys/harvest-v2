import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The personal header's bell opens the shared notifications sheet (founder's navigation reference). The list and the read call are synthetic,
// so this spec covers the sheet itself; the notices' own reads are covered by the community notification specs.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ reducedMotion: "reduce", actionTimeout: 20_000, navigationTimeout: 60_000 });
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const notice = (id: string, kind: string, actorName: string | null, hours: number, read: boolean) => ({ id, kind, actorName, count: 1, createdAt: ago(hours), read, slug: "synthetic-community", community: "Synthetic Community", postId: null, spaceSlug: null, channelId: null, conversationId: null, detail: {}, targetType: "post", actorUserId: null, actorPhotoUrl: null, actorUnavailable: false });

test("the personal bell opens the notifications sheet, marks all read and links to each item", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir("audit-shots", { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  // Synthetic notices; the read call is answered here, nothing is sent.
  const items = [notice("n1", "reply", "Synthetic Daniel", 1, false), notice("n2", "announcement", null, 5, false), notice("n3", "like", "Synthetic Ruth", 30, true)];
  await page.route("**/api/account/notifications/unread", (route) => route.fulfill({ json: { unread: 2 } }));
  await page.route("**/api/account/notifications", (route) => route.fulfill({ json: { unread: 2, items, unreadBySlug: { "synthetic-community": 2 } } }));
  await page.route("**/api/communities/synthetic-community/notifications/read", (route) => route.fulfill({ json: { ok: true } }));
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  const bell = page.locator("[data-phone-header-row] [data-phone-notifications]");
  const sheet = page.locator("[data-phone-notifications-page]");
  await expect(async () => { await bell.click(); await expect(sheet).toBeVisible({ timeout: 2_000 }); }).toPass();
  await expect(sheet.locator("[data-notification-rows] li")).toHaveCount(3);
  await expect(sheet.locator("[data-unread-dot]")).toHaveCount(2);
  await expect(sheet.getByRole("link").first()).toHaveAttribute("href", /\/communities\/synthetic-community/);
  expect((await sheet.boundingBox())!.height).toBeCloseTo(844 * 0.8, -1);
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await page.screenshot({ path: `audit-shots/notifications-personal-390-${mode}.png`, animations: "disabled", caret: "initial" });
    const result = await new AxeBuilder({ page }).include("[data-phone-notifications-page]").analyze();
    expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), mode).toEqual([]);
  }
  await sheet.getByRole("button", { name: "Mark all as read" }).click();
  await expect(sheet.locator("[data-unread-dot]")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  // The header's bell drops its unread count with it.
  await expect(bell).toHaveAccessibleName("Notifications");
  expect(errors).toEqual([]);
});

test("mark all reaches communities whose unread notices are too old to be listed, and a failed read can be retried", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  // Three old unread notices in one community, sixty newer read ones in another: only the newer ones are listed.
  const items = Array.from({ length: 60 }, (_, index) => notice(`b${index}`, "like", "Synthetic Ruth With A Very Long Name Indeed", index + 1, true));
  const marked: string[] = [];
  let reads = 0;
  await page.route("**/api/account/notifications/unread", (route) => route.fulfill({ json: { unread: 3 } }));
  await page.route("**/api/account/notifications", (route) => ++reads === 1 ? route.fulfill({ status: 500, json: {} })
    : route.fulfill({ json: { unread: 3, items: items.map((item) => ({ ...item, slug: "newer", community: "A community with a very long name that has to be shortened in the row" })), unreadBySlug: { older: 3, newer: 0 } } }));
  await page.route("**/api/communities/*/notifications/read", (route) => { marked.push(new URL(route.request().url()).pathname); return route.fulfill({ json: { ok: true } }); });
  await page.goto("/account/welcome");
  const bell = page.locator("[data-phone-header-row] [data-phone-notifications]"), sheet = page.locator("[data-phone-notifications-page]");
  await expect(async () => { await bell.click(); await expect(sheet).toBeVisible({ timeout: 2_000 }); }).toPass();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await expect(sheet.locator("[data-phone-count]")).toHaveText("");
  await sheet.getByRole("button", { name: "Try again" }).click();
  await expect(sheet.locator("[data-notification-rows] li")).toHaveCount(60);
  // The long community name is shortened, never the time.
  const time = sheet.locator("[data-notification-rows] li").first().getByText(/ago$/);
  expect(await time.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await sheet.getByRole("button", { name: "Mark all as read" }).click();
  await expect(sheet.locator("[data-phone-count]")).toHaveText("No unread notifications");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(bell).toHaveAccessibleName("Notifications");
  expect(marked).toEqual(["/api/communities/older/notifications/read"]);
});
