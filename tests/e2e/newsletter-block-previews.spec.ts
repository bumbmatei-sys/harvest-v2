import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand } from "../../src/lib/email/blocks";

// "Add a block": every tile shows its whole block, nothing cut off at the bottom, across the tile's width. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

/** Each preview is a page 390 wide, of which its tile shows 334 in height. */
async function whole(page: Page, where: string) {
  const tiles = page.locator("[data-add-tiles] [data-add]");
  await expect(tiles.first()).toBeVisible();
  const keys = await tiles.evaluateAll((all) => all.map((one) => one.getAttribute("data-add")!));
  expect(keys.length).toBeGreaterThan(25);
  for (const key of keys) {
    const tile = page.locator(`[data-add-tiles] [data-add="${key}"]`);
    await tile.scrollIntoViewIfNeeded();
    const measure = async () => {
      const frame = await (await tile.locator("iframe").elementHandle())!.contentFrame();
      return frame!.evaluate(() => { const block = document.querySelector("body>table")?.getBoundingClientRect(); return block ? { width: Math.round(block.width), over: Math.max(0, Math.ceil(block.bottom) - 334), above: Math.max(0, -Math.floor(block.top)) } : null; });
    };
    await expect.poll(measure, { message: `${where} ${key}` }).toEqual({ width: 366, over: 0, above: 0 });
  }
}

test("newsletter and article: every block preview is whole", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/newsletter/campaigns`, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.locator("[data-add-open]").click();
  await whole(page, "newsletter");
  const posts = `/api/workspaces/${tenant}/blog/posts`;
  const made = await (await page.request.post(posts, { headers, data: {} })).json() as { id: string; version: number };
  const saved = await page.request.put(`${posts}/${made.id}`, { headers, data: { version: made.version, title: "Youth night", slug: `youth-${Date.now().toString(36)}`, excerpt: "",
    body: { kind: "harvest-blocks-v1", doc: { version: 2, brand: { ...defaultBrand }, blocks: [{ id: "text0001", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Bring a friend." }] }] } }] } } } });
  expect(saved.status(), await saved.text()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/blog/${made.id}`);
  const drawer = page.locator("[data-article-add-drawer]");
  await expect(async () => { await page.locator("[data-article-add-block]").click(); await expect(drawer).toBeVisible({ timeout: 2000 }); }).toPass({ timeout: 90_000 });
  await whole(page, "article");
});
