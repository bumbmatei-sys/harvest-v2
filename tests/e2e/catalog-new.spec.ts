import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// "New course" and "New product" open the new builder at once, on a phone and on a computer. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/catalog-new";

async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    await settleForAxe(page);
    const width = page.viewportSize()!.width;
    const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
    expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
  }
}

test("new products and courses open the new builder and save", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" }, timeout: 120_000 });
  const tenant = (await response.json() as { tenantId: string }).tenantId, root = `/workspaces/${tenant}/products`;

  // A computer: the list's button, then a product with a file, published from the builder.
  await page.goto(root, { timeout: 120_000 });
  await page.getByRole("link", { name: "New product" }).first().click();
  await expect(page).toHaveURL(new RegExp("/products/new/download$"), { timeout: 90_000 });
  const builder = page.locator("[data-course-builder]");
  await expect(builder).toBeVisible({ timeout: 90_000 });
  await look(page, "new-product");
  await builder.locator("#builder-title").fill("Prayer guide");
  await page.context().setExtraHTTPHeaders({});
  await builder.locator('input[type="file"]').last().setInputFiles({ name: "guide.txt", mimeType: "text/plain", buffer: Buffer.from("Prayer guide\n".repeat(50)) });
  await expect(builder.locator("[data-builder-block]")).toHaveCount(1, { timeout: 90_000 });
  await expect(page.locator('[data-course-preview="download"]')).toContainText("guide.txt");
  await builder.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-confirm]").click();
  await expect(page).toHaveURL(new RegExp(`${root}/[0-9a-f-]{36}$`), { timeout: 90_000 });
  await expect(builder.locator("[data-builder-publish]")).toHaveText("Published", { timeout: 90_000 });
  await look(page, "product");
  // The list has one row of chips.
  await page.goto(root);
  const rows = await page.locator("[data-catalog-chips] button, [data-catalog-chips] a").evaluateAll((nodes) => [...new Set(nodes.filter((node) => node.getClientRects().length).map((node) => Math.round(node.getBoundingClientRect().top / 30)))]);
  expect(rows.length).toBe(1);
  await look(page, "list");

  // A phone: a new course is the builder at once; its first save keeps the lesson.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/new/course`);
  const phone = page.locator("[data-builder-screen]:not([data-lesson-screen])");
  await expect(phone.locator("[data-builder-publish]")).toBeVisible({ timeout: 90_000 });
  await look(page, "new-course-phone");
  await phone.locator('[data-builder-profile]').click();
  await page.locator("#product-title").fill("Praying at home");
  await page.keyboard.press("Escape");
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="text"]').click();
  await page.locator("[data-lesson-screen]").getByRole("switch", { name: "Visible to learners" }).click();
  await page.locator("[data-lesson-screen]").getByRole("button", { name: "Back" }).click();
  await phone.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-confirm]").click();
  await expect(page).toHaveURL(new RegExp(`${root}/[0-9a-f-]{36}$`), { timeout: 90_000 });
  await expect(phone.locator("[data-builder-block]")).toHaveCount(1, { timeout: 90_000 });
  await expect(phone.locator("[data-builder-publish]")).toHaveText("Published");
  await page.goto(`${root}/new/download`);
  await expect(page.locator("[data-builder-publish]")).toBeVisible({ timeout: 90_000 });
  await look(page, "new-product-phone");
});

test("a new course locks its fields while it is made, and a refused first publish says why", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" }, timeout: 120_000 });
  const tenant = (await response.json() as { tenantId: string }).tenantId, root = `/workspaces/${tenant}/products`;
  // A slow save: nothing can be typed into what is about to be replaced.
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`**/api/workspaces/${tenant}/catalog`, async (route) => { if (route.request().method() === "POST") await held; await route.continue(); });
  await page.goto(`${root}/new/course`, { timeout: 120_000 });
  const builder = page.locator("[data-course-builder]");
  await builder.locator("#builder-title").fill("Slow to save");
  await builder.getByRole("button", { name: /Add text lesson/i }).click();
  await expect(builder.locator("#builder-title")).toBeDisabled();
  await expect(builder.locator("#builder-summary")).toBeDisabled();
  release();
  await expect(page.locator("[data-course-lesson]")).toBeVisible({ timeout: 90_000 });
  await page.unroute(`**/api/workspaces/${tenant}/catalog`);
  // A refused publish of a brand-new product opens its draft with the reason.
  await page.route("**/catalog/*/state", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "That could not be published just now." }) }));
  await page.goto(`${root}/new/download`);
  await builder.locator("#builder-title").fill("Refused guide");
  // A product needs a file before it can be published.
  await page.context().setExtraHTTPHeaders({});
  await builder.locator('input[type="file"]').last().setInputFiles({ name: "refused.txt", mimeType: "text/plain", buffer: Buffer.from("A guide\n".repeat(20)) });
  await expect(builder.locator("[data-builder-block]")).toHaveCount(1, { timeout: 90_000 });
  await builder.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-confirm]").click();
  await expect(page).toHaveURL(new RegExp(`${root}/[0-9a-f-]{36}$`), { timeout: 90_000 });
  // The draft that opens says it was refused (a mocked body reads as the general message).
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("Something went wrong", { timeout: 90_000 });
});
