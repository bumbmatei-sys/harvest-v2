import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import type { Locator, Page } from "@playwright/test";
import { origin, signIn } from "./helpers/session";

// On a slow phone the page is seen before it is ready: what is typed then must not be lost.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

async function typedAsSoonAsItCanBe(page: Page, path: string, field: (page: Page) => Locator) {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const scripts = /\/_next\/static\/.*\.js/;
  await page.route(scripts, async (route) => { await held; await route.continue(); });
  await page.goto(path, { waitUntil: "commit" });
  const box = field(page);
  await expect(box).toBeVisible();
  // Typed with the keys, as a person does, while none of the page's code has arrived.
  await box.click();
  await page.keyboard.type("Harvest supper");
  release();
  await expect.poll(() => box.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps")))).toBe(true);
  await expect(box).toHaveValue("Harvest supper");
  await expect(box).toBeFocused();
  await page.unroute(scripts);
}

test("words typed into a search or a message as soon as they can be typed stay", async ({ page }) => {
  test.setTimeout(420_000);
  await signIn(page, `early-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const tenant = ((await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Church", audience: "church" } })).json()) as { tenantId: string }).tenantId;
  await typedAsSoonAsItCanBe(page, `/workspaces/${tenant}/connect/responses`, (p) => p.getByRole("searchbox", { name: "Search responses" }));

  // The list is filtered by those words, not only showing them.
  for (const title of ["Harvest supper notes", "Winter prayer walk"]) {
    const draft = (await (await page.request.post(`/api/workspaces/${tenant}/blog/posts`, { headers })).json()) as { id: string; version: number };
    expect((await page.request.put(`/api/workspaces/${tenant}/blog/posts/${draft.id}`, { headers, data: { version: draft.version, title, slug: title.toLowerCase().replaceAll(" ", "-"), excerpt: "", body: { type: "doc", content: [{ type: "paragraph" }] } } })).ok()).toBe(true);
  }
  await typedAsSoonAsItCanBe(page, `/workspaces/${tenant}/blog`, (p) => p.getByRole("searchbox").filter({ visible: true }));
  await expect(page.getByText("Harvest supper notes").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("Winter prayer walk").filter({ visible: true })).toHaveCount(0);

  const api = `/api/workspaces/${tenant}/communities`, slug = `early-${randomUUID().slice(0, 8)}`;
  const community = (await (await page.request.post(api, { headers, data: { name: "Harvest Community", slug } })).json()) as { id: string; version: number };
  const settings = (await (await page.request.patch(`${api}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json()) as { version: number };
  expect((await page.request.post(`${api}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.post(`/api/communities/${slug}/chat/channels`, { headers, data: { name: "General" } })).ok()).toBe(true);
  const { channels } = (await (await page.request.get(`/api/communities/${slug}/chat/state`)).json()) as { channels: { id: string }[] };
  await typedAsSoonAsItCanBe(page, `/communities/${slug}/chat?channel=${channels[0].id}`, (p) => p.locator("[data-cp-composer] textarea"));
  // The message box knows the words: they are sent.
  await page.locator("[data-cp-composer] textarea").press("Enter");
  await expect(page.locator("[data-cp-composer] textarea")).toHaveValue("");
  await expect(page.getByText("Harvest supper", { exact: true }).filter({ visible: true }).first()).toBeVisible();
});
