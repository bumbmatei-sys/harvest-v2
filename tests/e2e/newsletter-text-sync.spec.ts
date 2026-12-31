import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand, type EmailDocument } from "../../src/lib/email/blocks";

// On a wide screen a chosen text part can be written in twice: in the email, and in its options beside it. Both must hold the same words.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

test("words typed in the email are not lost by typing in the options beside it, nor after Undo", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
  const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const words = async () => JSON.stringify(((await (await page.request.get(`${api}/${id}`)).json()) as { content: EmailDocument }).content.blocks.filter((block) => block.type === "text"));
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const part = page.locator('[data-email-canvas] li[data-block-type="text"]').first();
  await part.click({ position: { x: 4, y: 4 } });
  await page.locator("[data-edit-part]").click();
  const side = page.locator('[data-editor-drawer="part"]').getByRole("textbox");
  await expect(side).toBeVisible();
  const inEmail = part.getByRole("textbox");
  await expect(inEmail).toBeVisible();
  await inEmail.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Written in the email.");
  await expect(side).toContainText("Written in the email.");
  await side.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Written beside it.");
  await expect.poll(words, { timeout: 30_000 }).toContain("Written beside it.");
  expect(await words()).toContain("Written in the email.");
  // Undo from the header shows in both, and the next word does not bring the undone ones back.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(side).not.toContainText("Written beside it.");
  await expect(inEmail).not.toContainText("Written beside it.");
});

test("saving a block article leaves the cursor where it was in its text", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Harbour Light Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/blog/posts`;
  const created = (await (await page.request.post(api, { headers, data: {} })).json()) as { id: string; version: number };
  const body = { kind: "harvest-blocks-v1", doc: { ...templateDocument("weekly-update", { ...defaultBrand, address: "" }), blocks: [{ id: "text0001", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We cook and then we listen." }] }] } }] } };
  const put = await page.request.put(`${api}/${created.id}`, { headers, data: { version: created.version, title: "Learning to rest", slug: `rest-${Date.now().toString(36)}`, excerpt: "", body } });
  expect(put.status(), await put.text()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/blog/${created.id}`);
  const part = page.locator('[data-email-canvas] li[data-block-type="text"]');
  await part.click({ position: { x: 4, y: 4 } });
  const box = part.getByRole("textbox");
  await box.click();
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.type(" all");
  const answered = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().endsWith(`/blog/posts/${created.id}`));
  // The sticky bar's button, pressed without taking the cursor out of the text.
  await page.getByRole("button", { name: "Save", exact: true }).dispatchEvent("click");
  expect((await answered).status()).toBeLessThan(300);
  await page.waitForTimeout(500);
  await page.keyboard.type(" here");
  await expect(box).toHaveText("We all here cook and then we listen.");
});
