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


/** The first save is stored and its answer lost. */
async function loseOneAnswer(page: Page, api: string, method: string) {
  let lose = true;
  await page.route(api, async (route) => {
    if (route.request().method() !== method || !lose) return route.continue();
    lose = false;
    await route.fetch();
    await route.abort();
  });
}

for (const editor of editors) {
  test(`${editor.name}: the same words sent again after a lost answer end as "Saved", when the connection returns`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api } = await editor.open(page);
    await loseOneAnswer(page, api, editor.method);
    await editor.field(page).fill("Saved, but no answer");
    await status(page, "error");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await status(page, "saved");
  });

  test(`${editor.name}: and by "Retry"`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api } = await editor.open(page);
    await loseOneAnswer(page, api, editor.method);
    await editor.field(page).fill("Saved, but no answer");
    await status(page, "error");
    // The drawer lies over the alert that holds the button.
    if (editor.name === "newsletter") await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^(Retry|Try again)$/ }).click();
    await status(page, "saved");
  });

  test(`${editor.name}: words typed while the leaving save runs are kept too`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api, stored, leave, back } = await editor.open(page);
    // The list is opened once first, so going back to it is quick and nothing but the save holds the leaving.
    const here = page.url();
    await page.goto(back);
    await page.goto(here);
    await expect(page.locator("[data-hydrated=true]").first()).toBeAttached();
    if (editor.name === "newsletter") await page.locator('[data-editor-row="mail"]').click();
    await page.route(api, async (route) => {
      if (route.request().method() === editor.method) await new Promise((done) => setTimeout(done, 1_500));
      await route.continue();
    });
    const field = editor.field(page);
    await field.fill("First words");
    if (editor.name === "form") await leave();
    else await page.evaluate((href) => { (document.querySelector(`header a[href="${href}"]`) as HTMLAnchorElement).click(); }, back);
    // Typing goes on without a stop until the page is gone; what was last on the screen is what has to be stored.
    let last = "First words";
    for (let next = 1; next < 60 && !page.url().endsWith(back); next++) {
      const words = `First words ${next}`;
      if (await field.fill(words, { timeout: 500 }).then(() => true, () => false)) last = words;
      await page.waitForTimeout(150);
      if (next === 30) break;
    }
    await expect(page).toHaveURL(new RegExp(`${back}$`));
    await expect.poll(stored).toBe(last);
  });

  test(`${editor.name}: if the rest cannot be saved, leaving asks`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api, leave, back } = await editor.open(page);
    let sent = 0;
    await page.route(api, async (route) => {
      if (route.request().method() !== editor.method) return route.continue();
      if (++sent === 1) { await new Promise((done) => setTimeout(done, 3_000)); return route.continue(); }
      return route.fulfill({ status: 500, json: { error: "no" } });
    });
    const field = editor.field(page);
    await field.fill("First words");
    if (editor.name === "form") await leave();
    else await page.evaluate((href) => { (document.querySelector(`header a[href="${href}"]`) as HTMLAnchorElement).click(); }, back);
    await expect.poll(() => sent).toBe(1);
    await field.fill("First words, and the rest");
    await expect(page.getByRole("alertdialog")).toBeVisible();
    expect(page.url()).not.toMatch(new RegExp(`${back}$`));
    // The question covers the page, so the field is looked for behind it.
    await expect(editor.name === "form" ? page.getByRole("textbox", { name: "Form title", includeHidden: true }) : field).toHaveValue("First words, and the rest");
  });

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
    await page.route(api, (route) => route.request().method() === editor.method ? route.fulfill({ status: 400, json: { error: "no" } }) : route.continue());
    const field = editor.field(page), before = await field.inputValue();
    await field.fill("This will not save");
    await status(page, "error");
    await field.fill(before);
    await status(page, "saved");
  });

  test(`${editor.name}: after a server failure, the text taken back is sent again before it is called saved`, async ({ page }) => {
    test.setTimeout(300_000);
    const { api, stored } = await editor.open(page);
    let failed = false;
    await page.route(api, async (route) => {
      if (route.request().method() !== editor.method || failed) return route.continue();
      failed = true;
      // Stored, then the server failed to say so.
      await route.fetch();
      await route.fulfill({ status: 500, json: { error: "no" } });
    });
    const field = editor.field(page), before = await field.inputValue();
    await field.fill("Stored, then the server failed");
    await status(page, "error");
    await field.fill(before);
    await status(page, "saved");
    expect(await stored()).toBe(before);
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

test("form: after a lost answer a published form offers Publish again", async ({ page }) => {
  test.setTimeout(300_000);
  const { api } = await editors[1].open(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Publish this form?" });
  await dialog.getByLabel("Public address").fill(`lost-answer-${Date.now().toString(36)}`);
  await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.locator("[data-publication-state]")).toHaveText("Published");
  await expect(page.locator("[data-publish]")).toHaveCount(0);
  await loseOneAnswer(page, api, "PUT");
  await editors[1].field(page).fill("Changed after publishing");
  await status(page, "error");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await status(page, "saved");
  await expect(page.locator("[data-publish]")).toBeVisible();
});

for (const secondFails of [false, true]) {
  test(`automation: words typed while the leaving save runs ${secondFails ? "and then cannot be saved are asked about" : "are kept too"}`, async ({ page }) => {
    test.setTimeout(300_000);
    const tenant = await ministry(page), api = `/api/workspaces/${tenant}/newsletter`;
    const audience = (await (await page.request.post(`${api}/audiences`, { headers, data: { name: "Everyone" } })).json()).id as string;
    const list = (await (await page.request.post(`${api}/lists`, { headers, data: { audienceId: audience, name: "Weekly list" } })).json()).id as string;
    const made = await page.request.post(`${api}/automations`, { headers, data: { name: "Welcome series", trigger: { type: "list", listId: list } } });
    expect(made.status(), await made.text()).toBeLessThan(300);
    const id = (await made.json()).id as string;
    await page.goto(`/workspaces/${tenant}/newsletter/automations/${id}`);
    await page.waitForLoadState("networkidle");
    let sent = 0;
    await page.route(`**/newsletter/automations/${id}`, async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      if (++sent === 1) { await new Promise((done) => setTimeout(done, 3_000)); return route.continue(); }
      return secondFails ? route.fulfill({ status: 500, json: { error: "no" } }) : route.continue();
    });
    const name = page.getByLabel("Automation name");
    await name.fill("Welcome");
    await page.getByRole("navigation", { name: "Automations", exact: true }).getByRole("link", { name: "Automations" }).click();
    await expect.poll(() => sent).toBe(1);
    await page.waitForTimeout(2_600);
    await name.fill("Welcome, friends");
    if (secondFails) {
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await expect(name).toHaveValue("Welcome, friends");
    } else {
      await expect(page).toHaveURL(/\/newsletter\/automations$/);
      expect((await (await page.request.get(`${api}/automations/${id}`)).json() as { name: string }).name).toBe("Welcome, friends");
    }
  });
}
