// An article gets its address from its title, also when it is published or scheduled without another edit: a public article never keeps the
// placeholder "draft-…" address, which could not be changed afterwards.
import { expect as base, test } from "./helpers/test";
import { openPublishDrawer } from "./helpers/publish-drawer";
import { origin, signIn } from "./helpers/session";

const expect = base.configure({ timeout: 30_000 });
// The app's service worker is kept out: once it is in charge of the page, its requests no longer pass through page.route, and the forced failure below never happens.
test.use({ serviceWorkers: "block", actionTimeout: 30_000, reducedMotion: "reduce" });
const headers = { origin };
const text = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Every Sunday in December a child lights a candle." }] }] };

test("publishing an untouched article gives it an address from its title", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Candle Church ${Date.now().toString(36)}`, audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/blog/posts`;
  const created = await (await page.request.post(api, { headers, data: {} })).json() as { id: string; version: number; slug: string };
  expect(created.slug).toMatch(/^draft-/);
  // A title and text stored while the address is still the placeholder (as a draft made from a document is).
  expect((await page.request.put(`${api}/${created.id}`, { headers, data: { version: created.version, title: "Why we light a candle", slug: created.slug, excerpt: null, seoTitle: null, seoDescription: null,
    coverFileId: null, shareFileId: null, harvestPage: true, body: text } })).status()).toBe(200);
  await page.goto(`/workspaces/${tenant}/blog/${created.id}`);
  await expect(page.locator("[data-blog-body] .docs-prose")).toBeVisible({ timeout: 180_000 });
  // The address could not be asked for: nothing is published under the placeholder.
  await page.route(`**${api}/${created.id}/slug?*`, (route) => route.fulfill({ status: 500, json: { error: "x" } }));
  const drawer = await openPublishDrawer(page);
  await drawer.locator("[data-publish-main]").click();
  await expect(drawer.getByRole("alert").filter({ hasText: "address" })).toBeVisible();
  expect((await (await page.request.get(`${api}/${created.id}`)).json()).post.status).toBe("draft");
  await page.unroute(`**${api}/${created.id}/slug?*`);
  await drawer.locator("[data-publish-main]").click();
  await expect.poll(async () => (await (await page.request.get(`${api}/${created.id}`)).json()).post).toMatchObject({ status: "published", slug: "why-we-light-a-candle" });
});
