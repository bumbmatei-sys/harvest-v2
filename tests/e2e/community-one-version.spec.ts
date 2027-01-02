import { randomUUID } from "node:crypto";
import { devices } from "@playwright/test";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Events and Forum have a phone version and a computer version. A page must build one of them, not both.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("a phone builds only the phone version, a computer only its own", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await signIn(page, `one-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const tenant = ((await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Church", audience: "church" } })).json()) as { tenantId: string }).tenantId;
  const api = `/api/workspaces/${tenant}/communities`, slug = `one-${randomUUID().slice(0, 8)}`;
  const community = (await (await page.request.post(api, { headers, data: { name: "Harvest Community", slug } })).json()) as { id: string; version: number };
  const settings = (await (await page.request.patch(`${api}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json()) as { version: number };
  expect((await page.request.post(`${api}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  const categories = (await (await page.request.get(`${api}/${community.id}/categories`)).json()) as { id: string }[];
  expect((await page.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId: categories[0]!.id, title: "Growing together", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Welcome." }] }] }, videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);
  const id = randomUUID(), start = Date.now() + 3 * 86_400_000;
  expect((await page.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers, data: { version: 0, title: "Sunday gathering", description: "Synthetic.", location: "Hall", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(`/api/workspaces/${tenant}/events/${id}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);

  // What each version is known by.
  const versions = {
    events: { phone: "[data-community-events] > *", computer: "#events-title" },
    forum: { phone: "[data-forum-phone] > *", computer: "#forum-title" },
  } as const;
  const context = await browser.newContext({ ...devices["Pixel 7"], storageState: await page.context().storageState(), reducedMotion: "reduce" });
  try {
    const phone = await context.newPage();
    for (const [name, marks] of Object.entries(versions)) {
      // Already in the server's page: the computer version is never sent to a phone.
      const html = await (await phone.request.get(`/communities/${slug}/${name}`)).text();
      expect(html, `${name} server page`).not.toContain(`id="${marks.computer.slice(1)}"`);
      await phone.goto(`/communities/${slug}/${name}`);
      await expect(phone.locator(marks.phone).first()).toBeVisible();
      await expect(phone.locator(marks.computer)).toHaveCount(0);
      if (process.env.B5_SHOTS) await phone.screenshot({ path: `${process.env.B5_SHOTS}/${name}-phone.png`, animations: "disabled" });
    }
  } finally { await context.close(); }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [name, marks] of Object.entries(versions)) {
    await page.goto(`/communities/${slug}/${name}`);
    await expect(page.locator(marks.computer)).toHaveCount(1);
    await expect(page.locator(marks.phone)).toHaveCount(0);
    if (process.env.B5_SHOTS) await page.screenshot({ path: `${process.env.B5_SHOTS}/${name}-computer.png`, animations: "disabled" });
    // A narrow window of a computer gets the phone version, and the wide one back.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(marks.phone).first()).toBeVisible();
    await expect(page.locator(marks.computer)).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(marks.computer)).toHaveCount(1);
  }
});
