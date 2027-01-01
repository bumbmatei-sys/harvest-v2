import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand } from "../../src/lib/email/blocks";

// At 150% text on a narrow phone the chosen part's tools stay on the screen, and the header's way to a broken part does not lie over "Back".
test.use({ reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 120_000, deviceScaleFactor: 2 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/editor-large-text";
for (const width of [360, 390]) test(`the email editor at 150% text, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street" });
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/newsletter/campaigns`, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.evaluate(() => { document.documentElement.style.fontSize = "150%"; });
  for (const type of ["hero", "text"]) {
    const part = page.locator(`[data-email-canvas] li[data-block-type="${type}"]`);
    await part.click({ position: { x: 4, y: 4 } });
    const bar = page.locator("[data-canvas-toolbar]");
    await expect(bar).toBeVisible();
    for (const tool of await bar.getByRole("button").all()) {
      const box = (await tool.boundingBox())!;
      expect(box.x, type).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, type).toBeLessThanOrEqual(width);
    }
    // Nor under the buttons that stay at the bottom.
    const add = (await page.locator("[data-add-open]").boundingBox())!;
    await expect.poll(async () => { const box = (await bar.boundingBox())!; return box.y + box.height; }, { message: type }).toBeLessThanOrEqual(add.y);
    await page.screenshot({ path: `${shots}/tools-${type}-${width}.png` });
  }
  await page.locator('[data-email-canvas] li[data-block-type="hero"]').click({ position: { x: 4, y: 4 } });
  await page.locator("[data-edit-part]").click();
  const panel = page.locator('[data-editor-drawer="part"]');
  await panel.getByRole("switch", { name: "Button" }).click();
  await panel.locator("select").first().selectOption("web");
  await panel.locator('input[inputmode="url"]').first().fill("htt");
  await panel.locator("[data-part-done]").click();
  await page.locator("[data-sonner-toast]").getByRole("button", { name: "Dismiss" }).click();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  const reason = page.locator("[data-save-reason]");
  await expect(reason).toBeVisible();
  // The whole of "Back" answers to "Back": the sentence's larger tap area stops short of it.
  const back = page.getByRole("link", { name: "Back", exact: true }).filter({ visible: true }).first(), box = (await back.boundingBox())!;
  for (const [x, y] of [[box.x + box.width - 1, box.y + box.height / 2], [box.x + box.width - 1, box.y + box.height - 2], [box.x + box.width - 1, box.y + 2]]) {
    expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest("[data-save-reason]")), [x, y]), `at ${x},${y}`).toBe(false);
  }
  await page.screenshot({ path: `${shots}/reason-${width}.png` });
});
