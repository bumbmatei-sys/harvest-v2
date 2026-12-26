import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { database } from "./helpers/reading-plans";

// Things change while someone is working (26 Dec): the open screen says what happened. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const headers = { origin };
const ministry = async (page: Page) => (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

async function openDoc(page: Page) {
  await signIn(page);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}/docs`;
  const doc = (await (await page.request.post(api, { headers, data: { title: "Synthetic plan" } })).json()) as { id: string };
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`);
  const body = page.locator(".ProseMirror").first();
  await expect(body).toBeVisible({ timeout: 90_000 });
  await body.click();
  await page.keyboard.type("Before. ");
  await expect(page.locator("[data-save-state=saved]")).toBeVisible();
  return { tenant, doc: doc.id, api, body };
}

test("A8 a document archived while someone types says Archived, not Saved", async ({ page }) => {
  test.setTimeout(400_000);
  const { api, doc } = await openDoc(page);
  expect((await page.request.patch(`${api}/${doc}`, { headers, data: { archived: true } })).ok()).toBe(true);
  await page.keyboard.type("After. ");
  await expect(page.locator("[data-save-state=saved]")).toHaveText("Archived");
});

test("B1 a document put in the bin while someone types: leaving asks", async ({ page }) => {
  test.setTimeout(400_000);
  const { api, doc } = await openDoc(page);
  expect((await page.request.patch(`${api}/${doc}`, { headers, data: { trashed: true } })).ok()).toBe(true);
  await page.keyboard.type("Words I would hate to lose. ");
  await expect(page.locator("[data-save-state=error]")).toBeVisible();
  await page.getByRole("link", { name: "Home" }).filter({ visible: true }).first().click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Discard your changes?");
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.locator(".ProseMirror").first()).toContainText("Words I would hate to lose.");
});

test("B2 a course archived while someone edits says it is archived", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `archived-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}/catalog`;
  const made = await (await page.request.post(api, { headers, data: { kind: "course", title: "Foundations", slug: `course-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", labels: { level: null, section: null, lesson: null }, sections: [] } })).json() as { id: string; version: number };
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const add = page.locator("[data-builder-add]");
  await expect(add).toBeVisible({ timeout: 90_000 });
  expect((await page.request.put(`${api}/${made.id}/state`, { headers, data: { version: made.version, state: "archived" } })).ok()).toBe(true);
  await add.click();
  await page.locator('[data-builder-tile="text"]').click();
  await page.locator("[data-lesson-screen]").getByLabel("Lesson title").fill("Welcome");
  await expect(page.getByText("This item is archived and cannot be changed.").filter({ visible: true }).first()).toBeVisible();
});

test("B3 a removed person reads that they are no longer in the ministry, with one way Home", async ({ page, browser }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = await ministry(page);
  const context = await browser.newContext(), member = await context.newPage();
  const email = `gone-${randomUUID()}@example.invalid`;
  await signIn(member, email);
  await database((admin) => admin.query("insert into workspace_members (tenant_id, user_id, role_id) select $1, id, 'member' from users where email = $2", [tenant, email]));
  await member.goto(`/workspaces/${tenant}/home`);
  await expect(member.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });
  await database((admin) => admin.query("delete from workspace_members where tenant_id = $1 and user_id = (select id from users where email = $2)", [tenant, email]));
  await member.reload();
  await expect(member.getByRole("heading", { name: "You are no longer in Grace Community Church." })).toBeVisible();
  await member.getByRole("link", { name: "Go to your Home" }).click();
  await expect(member).toHaveURL(/\/account\//);
  await context.close();
});

test("D6 saying you will come to an event that was just cancelled says it was cancelled", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page, `rsvp-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), id = randomUUID(), api = `/api/workspaces/${tenant}/events/${id}`;
  const communities = `/api/workspaces/${tenant}/communities`, slug = `rsvp-${randomUUID().slice(0, 8)}`;
  const community = (await (await page.request.post(communities, { headers, data: { name: "Prayer Circle", slug } })).json()) as { id: string; version: number };
  const settings = (await (await page.request.patch(`${communities}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json()) as { version: number };
  expect((await page.request.post(`${communities}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  await page.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } });
  const starts = Date.now() + 7 * 86_400_000;
  expect((await page.request.put(api, { headers, data: { version: 0, title: "Synthetic gathering", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);
  await database((admin) => admin.query("insert into community_event_links (tenant_id, event_id, community_id) values ($1, $2, $3) on conflict do nothing", [tenant, id, community.id]));
  expect((await page.request.patch(api, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  await page.goto(`/communities/${slug}/events/${id}`);
  const going = page.getByRole("button", { name: "Going", exact: true }).filter({ visible: true }).first();
  await expect(going).toBeVisible({ timeout: 90_000 });
  expect((await page.request.patch(api, { headers, data: { action: "cancel", version: 2 } })).ok()).toBe(true);
  await going.click();
  await expect(page.getByText("This event was cancelled.").filter({ visible: true }).first()).toBeVisible();
});
