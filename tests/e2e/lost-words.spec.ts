import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Typed words never get lost (docs/plans/lost-words.md). One test per line of part A, named by its number.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const expect = baseExpect.configure({ timeout: 30_000 });
const headers = { origin };

async function ministry(page: Page) {
  const email = await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Hill Church ${Date.now().toString(36)}`, audience: "church" } })).json()).tenantId as string;
  return { email, tenant };
}
async function article(page: Page) {
  const made = await ministry(page);
  const id = ((await (await page.request.post(`/api/workspaces/${made.tenant}/blog/posts`, { headers, data: {} })).json()) as { id: string }).id;
  const api = `/api/workspaces/${made.tenant}/blog/posts/${id}`;
  await page.goto(`/workspaces/${made.tenant}/blog/${id}`, { timeout: 180_000 });
  await expect(page.locator("[data-blog-body] .docs-prose")).toBeVisible({ timeout: 180_000 });
  return { ...made, api };
}
const title = (page: Page) => page.getByLabel("Title", { exact: true });
const text = (page: Page) => page.getByRole("textbox", { name: "Article text" });
const step = (page: Page, name: string) => { const label = new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`);
  return page.getByRole("button", { name: label }).or(page.getByRole("link", { name: label })).or(page.getByRole("tab", { name: label })).first(); };
const saveButton = (page: Page) => page.getByRole("button", { name: "Save", exact: true });
const stored = async (page: Page, api: string) => JSON.stringify(await (await page.request.get(api)).json());

test("A1: article text stays when Settings is opened before saving", async ({ page }) => {
  test.setTimeout(600_000);
  const { api } = await article(page);
  await text(page).click();
  await page.keyboard.type("Words typed before the settings");
  await step(page, "Settings and SEO").click();
  await expect(page.locator("#blog-excerpt")).toBeVisible();
  await step(page, "Write").click();
  await expect(text(page)).toContainText("Words typed before the settings");
  await text(page).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" and after");
  await saveButton(page).click();
  await expect.poll(() => stored(page, api)).toContain("Words typed before the settings and after");
});

test("A2: what is typed while a save runs is kept, and still asks to be saved", async ({ page }) => {
  test.setTimeout(600_000);
  const { api } = await article(page);
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  let first = true;
  await page.route(`**${api}`, async (route) => {
    if (route.request().method() === "PUT" && first) { first = false; await held; }
    await route.continue();
  });
  await title(page).fill("First title");
  await text(page).click();
  await page.keyboard.type("First words.");
  await saveButton(page).click();
  await title(page).fill("Newer title");
  await text(page).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Newer words.");
  release();
  await expect.poll(() => stored(page, api)).toContain("First words.");
  await expect(title(page)).toHaveValue("Newer title");
  // The save bar stays for the newer words, and saving stores them.
  await saveButton(page).click();
  await expect.poll(() => stored(page, api)).toContain("First words. Newer words.");
  expect(await stored(page, api)).toContain("Newer title");
});

test("A13: signed out while writing keeps the page, asks to sign in again, then saves", async ({ page }) => {
  test.setTimeout(600_000);
  const { api } = await article(page);
  const address = page.url();
  await title(page).fill("Written while signed out");
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await saveButton(page).click();
  const asked = page.getByRole("alertdialog");
  await expect(asked).toContainText("Sign in again to save");
  await expect(asked.getByRole("link", { name: "Sign in" })).toHaveAttribute("target", "_blank");
  expect(page.url()).toBe(address);
  // Signing in happens elsewhere in the same browser; coming back saves what was waiting.
  await page.context().addCookies(cookies);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(asked).toBeHidden();
  await expect.poll(() => stored(page, api)).toContain("Written while signed out");
  await expect(title(page)).toHaveValue("Written while signed out");
});

test("A4: the page builder keeps a colleague's saved text", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  const api = `/api/workspaces/${tenant}/link-in-bio`;
  await page.goto(`/workspaces/${tenant}/link-in-bio`, { timeout: 180_000 });
  await step(page, "Publish").click();
  const visibility = page.locator("[data-bio-visibility]");
  await expect(visibility).toBeVisible({ timeout: 180_000 });
  // The page exists once something of it is saved.
  await step(page, "Profile").click();
  const saveDraft = page.getByRole("button", { name: "Save draft" });
  await page.getByLabel("Name", { exact: true }).fill("Hill Church page");
  await saveDraft.click();
  type View = { version: number; draft: { blocks: unknown[] } & Record<string, unknown> };
  const view = async () => await (await page.request.get(api)).json() as View;
  await expect.poll(async () => (await view()).version).toBeGreaterThan(0);
  const before = await view();
  const colleague = { type: "text", id: "colleag1", hidden: false, tab: (before.draft.tabs as { id: string }[])[0].id, title: "From a colleague", body: "Words saved elsewhere" };
  const other = await page.request.put(api, { headers, data: { version: before.version, definition: { ...before.draft, blocks: [...before.draft.blocks, colleague] } } });
  expect(other.ok(), await other.text()).toBe(true);
  await step(page, "Publish").click();
  await visibility.getByLabel("Unlisted").click();
  await expect(visibility.getByLabel("Unlisted")).toBeChecked();
  await step(page, "Profile").click();
  await page.getByLabel("Name", { exact: true }).fill("Hill Church, renamed");
  await saveDraft.click();
  await expect.poll(async () => JSON.stringify((await view()).draft)).toContain("Hill Church, renamed");
  expect(JSON.stringify((await view()).draft)).toContain("Words saved elsewhere");
});

test("A3: going Back right after typing in a document keeps the words", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = await (await page.request.post(api, { headers, data: { title: "Back test" } })).json() as { id: string; pageId: string };
  await page.goto(`/workspaces/${tenant}/docs`, { timeout: 180_000 });
  await page.getByRole("link", { name: /Back test/ }).first().click();
  const editor = page.locator(".docs-prose");
  await expect(editor).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('[data-save-state="saved"]:visible')).toBeVisible();
  await editor.click();
  await page.keyboard.type("The last words before Back");
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/docs$`));
  await expect.poll(async () => JSON.stringify(await (await page.request.get(`${api}/${doc.id}/pages/${doc.pageId}`)).json())).toContain("The last words before Back");
});

// Part B, shared: windows ask like bottom sheets, a form without a window asks on leaving, and a save never wipes newer typing.
const question = (page: Page) => page.getByRole("alertdialog").filter({ hasText: "Discard your changes?" });

test("B: a dialog with something typed asks before it closes", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  await page.goto(`/workspaces/${tenant}/blog`, { timeout: 180_000 });
  const settings = page.getByRole("button", { name: "Blog settings" });
  const dialog = page.getByRole("dialog");
  // Nothing typed: it simply closes.
  await settings.click({ timeout: 180_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await settings.click();
  await dialog.getByLabel("Intro").fill("News from our church family");
  await page.keyboard.press("Escape");
  await question(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog.getByLabel("Intro")).toHaveValue("News from our church family");
  await dialog.getByRole("button", { name: "Close" }).click();
  await question(page).getByRole("button", { name: "Discard" }).click();
  await expect(dialog).toBeHidden();
});

test("B: leaving a half written note asks first", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  const made = await page.request.post(`/api/workspaces/${tenant}/companies`, { headers, data: { name: "Hope Church", domain: "" } });
  expect(made.ok(), await made.text()).toBe(true);
  const id = ((await made.json()) as { id: string }).id;
  await page.goto(`/workspaces/${tenant}/crm/companies/${id}`, { timeout: 180_000 });
  const note = page.getByRole("textbox", { name: /new note/i });
  await note.fill("Spoke with their pastor", { timeout: 180_000 });
  await page.locator(`a[href="/workspaces/${tenant}/crm/companies"]`).first().click();
  await question(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(note).toHaveValue("Spoke with their pastor");
  await expect(page).toHaveURL(new RegExp(`/crm/companies/${id}$`));
});

test("B: what is typed while the receipt footer saves is kept", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/giving/receipt-settings", async (route) => {
    if (route.request().method() === "PUT") await held;
    await route.continue();
  });
  await page.goto(`/workspaces/${tenant}/giving/receipt-settings`, { timeout: 180_000 });
  const footer = page.locator("#receipt-footer");
  await footer.fill("Thank you", { timeout: 180_000 });
  await page.locator("[data-receipt-footer-form]").getByRole("button", { name: /save/i }).click();
  await footer.fill("Thank you for standing with us");
  const answered = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("receipt-settings"));
  release();
  await answered;
  await expect(page.locator("[data-receipt-footer-form]").getByRole("button", { name: /save/i })).toBeEnabled();
  await expect(footer).toHaveValue("Thank you for standing with us");
});
