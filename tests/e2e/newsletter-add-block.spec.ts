import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand } from "../../src/lib/email/blocks";

// Add a block: "Write it myself" opens the new block to be written at once, and Design is the first thing in the drawer. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/newsletter-add-block";

async function open(page: Page) {
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
  const made = await page.request.post(`/api/workspaces/${tenant}/newsletter/campaigns`, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${(await made.json()).id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
}
const picture = async (page: Page, name: string) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    await page.screenshot({ path: `${shots}/${name}-${scheme}.png` });
  }
};

for (const width of [360, 390, 430]) test(`a phone: Design first, and a block written by hand opens at once, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width, height: 844 });
  await open(page);
  const drawer = page.locator('[data-editor-drawer="add"]'), editing = page.locator('[data-editor-drawer="part"]');
  for (const [kind, type] of [["place", "place"], ["events", "events"], ["articles", "articles"]] as const) {
    await page.locator("[data-add-open]").click();
    const design = drawer.locator('[data-editor-row="design"]');
    await expect(design).toBeInViewport({ ratio: 1 });
    expect((await design.boundingBox())!.y).toBeLessThan((await drawer.locator("[data-add]").first().boundingBox())!.y);
    if (kind === "place") await picture(page, `add-${width}`);
    await drawer.locator(`[data-add="${kind}"]`).click();
    await drawer.locator("[data-add-empty]").click();
    await expect(editing, type).toBeVisible();
    await expect(editing.locator("[data-block-editor]"), type).toBeVisible();
    if (kind === "place") await picture(page, `written-${width}`);
    await editing.getByRole("button", { name: "Back", exact: true }).click();
    await expect(editing).toHaveCount(0);
    await expect(page.locator(`[data-email-canvas] li[data-block-type="${type}"]`).last()).toBeVisible();
  }
});

test("a computer: Design stands above the blocks, and a block written by hand opens beside the email", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const panel = page.locator("[data-editor-panel]"), design = panel.locator('[data-editor-row="design"]');
  expect((await design.boundingBox())!.y).toBeLessThan((await panel.locator("[data-add-tiles]").boundingBox())!.y);
  await picture(page, "add-1440");
  await panel.locator('[data-add="place"]').click();
  await panel.locator("[data-add-empty]").click();
  await expect(panel.locator('[data-editor-drawer="part"] [data-block-editor]')).toBeVisible();
  // After the page has settled, the fields are still on the screen.
  await page.waitForTimeout(1000);
  await expect(panel.locator('[data-editor-drawer="part"] input').first()).toBeInViewport({ ratio: 1 });
  await picture(page, "written-1440");
});

test("an article: a block written by hand opens at once", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/blog/posts`;
  const made = await (await page.request.post(api, { headers, data: {} })).json() as { id: string; version: number };
  const saved = await page.request.put(`${api}/${made.id}`, { headers, data: { version: made.version, title: "Youth night", slug: `youth-${Date.now().toString(36)}`, excerpt: "",
    body: { kind: "harvest-blocks-v1", doc: { version: 2, brand: { ...defaultBrand }, blocks: [{ id: "text0001", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Bring a friend." }] }] } }] } } } });
  expect(saved.status(), await saved.text()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/blog/${made.id}`);
  const drawer = page.locator("[data-article-add-drawer]");
  // The button answers once the page has taken over.
  await expect(async () => { await page.locator("[data-article-add-block]").click(); await expect(drawer).toBeVisible({ timeout: 2000 }); }).toPass({ timeout: 90_000 });
  await drawer.locator('[data-add="place"]').click();
  await drawer.locator("[data-add-empty]").click();
  await expect(page.locator("[data-article-part-drawer] [data-block-editor]")).toBeVisible();
});
