import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand, type EmailDocument } from "../../src/lib/email/blocks";

// One field that cannot be stored stops every save of the email. The editor names the part and leads to it. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/newsletter-save-blocked";

test("a half-typed link names its part, leads there, and saving goes on once it is mended", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
  const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()) as { content: EmailDocument };
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();

  await page.locator('[data-email-canvas] li[data-block-type="hero"]').click({ position: { x: 4, y: 4 } });
  await page.locator("[data-edit-part]").click();
  const panel = page.locator('[data-editor-drawer="part"]');
  await panel.getByRole("switch", { name: "Button" }).click();
  await panel.locator("select").first().selectOption("web");
  const link = panel.locator('input[inputmode="url"]').first(), good = "https://example.org/youth";
  await link.fill("htt");
  await expect(page.locator('[data-save-status="invalid"]')).toContainText("check the link");
  // While its part is open nothing is added above, so nothing moves under the typing.
  await expect(page.getByText("Not saved: check the link in")).toHaveCount(1);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  await panel.locator("[data-part-done]").click();
  const blocked = page.locator("[data-sonner-toast]");
  await expect(blocked).toContainText("Not saved: check the link in");
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      await expect(blocked).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({ path: `${shots}/blocked-${width}-${scheme}.png` });
    }
  }
  // Closed, the reason stays in the header and still leads there; the part is brought into view.
  await blocked.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  const reason = page.locator("[data-save-reason]");
  await expect(reason).toHaveText("Not saved: check the link in Picture card");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.screenshot({ path: `${shots}/closed-1440.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(reason).toBeInViewport();
  await page.screenshot({ path: `${shots}/closed-390.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await reason.click();
  await expect(page.locator('[data-email-canvas] li[data-block-type="hero"]')).toBeInViewport();
  await expect(link).toHaveValue("htt");
  await link.fill(good);
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  await panel.locator("[data-part-done]").click();
  await expect(blocked).toHaveCount(0);
  expect((await stored()).content.blocks.find((block) => block.type === "hero")).toMatchObject({ buttonUrl: good });
});

test("a block article that cannot be stored says which part, and keeps what was written", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Harbour Light Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/blog/posts`;
  const created = (await (await page.request.post(api, { headers, data: {} })).json()) as { id: string; version: number };
  const template = templateDocument("weekly-update", { ...defaultBrand, address: "" });
  const hero = template.blocks.find((block) => block.type === "hero")!;
  const put = await page.request.put(`${api}/${created.id}`, { headers, data: { version: created.version, title: "Learning to rest", slug: `rest-${Date.now().toString(36)}`, excerpt: "", body: { kind: "harvest-blocks-v1", doc: { ...template, blocks: [hero] } } } });
  expect(put.status(), await put.text()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/blog/${created.id}`);
  await page.locator('[data-email-canvas] li[data-block-type="hero"]').click({ position: { x: 4, y: 4 } });
  await page.locator("[data-edit-part]").click();
  await page.getByRole("switch", { name: "Button" }).click();
  await page.locator("select").filter({ has: page.locator('option[value="web"]') }).selectOption("web");
  const link = page.locator('input[inputmode="url"]').last();
  await link.fill("htt");
  await page.keyboard.press("Escape");
  let sent = 0;
  page.on("request", (request) => { if (request.method() === "PUT" && request.url().endsWith(`/blog/posts/${created.id}`)) sent++; });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not saved: check the link in Picture card" })).toBeVisible();
  expect(sent).toBe(0);
});
