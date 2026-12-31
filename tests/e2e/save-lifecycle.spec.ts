import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand } from "../../src/lib/email/blocks";

// What the newsletter and form editors say about saving is true: a save whose answer is lost is not a colleague's change, an edit taken back clears
// "Not saved", and leaving keeps the last words without a question. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

const headers = { origin };
async function ministry(page: Page) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
}
const editors = [
  { name: "newsletter", method: "PATCH", field: (page: Page) => page.locator("#nl-subject"), async open(page: Page) {
    const tenant = await ministry(page), api = `/api/workspaces/${tenant}/newsletter/campaigns`;
    const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street, Springfield" });
    const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
    expect(made.status(), await made.text()).toBeLessThan(300);
    const id = (await made.json()).id as string, url = `/workspaces/${tenant}/newsletter/campaigns/${id}`;
    await page.goto(url);
    await expect(page.locator("[data-hydrated=true]")).toBeAttached();
    await page.locator('[data-editor-row="mail"]').click();
    return { api: `**/newsletter/campaigns/${id}`, back: `/workspaces/${tenant}/newsletter/campaigns`, stored: async () => (await (await page.request.get(`${api}/${id}`)).json()).subject as string,
      leave: async () => { await page.keyboard.press("Escape"); await page.locator(`header a[href="/workspaces/${tenant}/newsletter/campaigns"]:visible`).first().click(); } };
  } },
  { name: "form", method: "PUT", field: (page: Page) => page.getByRole("textbox", { name: "Form title" }), async open(page: Page) {
    const tenant = await ministry(page);
    await page.goto(`/workspaces/${tenant}/crm/forms/new`);
    await page.locator('[data-template="visitor"]').click();
    await expect(page).toHaveURL(/\/crm\/forms\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop()!;
    await expect(page.locator("[data-question-list]")).toBeVisible();
    return { api: `**/crm/forms/${id}`, back: `/workspaces/${tenant}/crm/forms`, stored: async () => (await (await page.request.get(`/api/workspaces/${tenant}/crm/forms/${id}`)).json()).definition.title as string,
      leave: async () => { await page.locator(`a[href="/workspaces/${tenant}/crm/forms"]:visible`).first().click(); } };
  } },
];
const status = (page: Page, value: string) => expect(page.locator(`[data-save-status="${value}"]`)).toBeAttached();

for (const editor of editors) {
  test(`${editor.name}: a save whose answer is lost is not a clash with a colleague`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api, stored } = await editor.open(page);
    let lose = true;
    await page.route(api, async (route) => {
      if (route.request().method() !== editor.method || !lose) return route.continue();
      lose = false;
      await route.fetch();
      await route.abort();
    });
    const field = editor.field(page);
    await field.fill("Saved, but no answer");
    await expect.poll(stored).toBe("Saved, but no answer");
    await status(page, "error");
    await field.fill("Typed after the lost answer");
    await expect.poll(stored).toBe("Typed after the lost answer");
    await status(page, "saved");
  });

  test(`${editor.name}: taking a failed edit back clears "Not saved"`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api } = await editor.open(page);
    await page.route(api, (route) => route.request().method() === editor.method ? route.fulfill({ status: 500, json: { error: "no" } }) : route.continue());
    const field = editor.field(page), before = await field.inputValue();
    await field.fill("This will not save");
    await status(page, "error");
    await field.fill(before);
    await status(page, "saved");
  });

  test(`${editor.name}: leaving straight after typing keeps the words and asks nothing`, async ({ page }) => {
    test.setTimeout(300_000);
    const { stored, leave, back } = await editor.open(page);
    await editor.field(page).fill("The last words");
    await leave();
    await expect(page).toHaveURL(new RegExp(`${back}$`));
    expect(await stored()).toBe("The last words");
  });
}
