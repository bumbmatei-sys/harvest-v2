import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { bioPublishDrawer, bioSaved, closeBioDrawer, openBioSection } from "./helpers/bio";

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

const window_ = (page: Page) => page.getByRole("alertdialog").filter({ hasText: "Sign in again to save" });
const line = (page: Page) => page.locator("[data-sign-in-line]:visible");
/** The code, typed in the window. The person signed in a moment ago, so the one-a-minute rule for their address is cleared first. */
async function signInThere(page: Page, email: string, wrongFirst = false) {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  await admin.query("delete from otp_cooldowns where email=$1", [email]);
  await admin.end();
  const codes = async () => (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8")).trim().split("\n").map((entry) => JSON.parse(entry) as { to: string; text: string }).filter((mail) => mail.to === email);
  const before = (await codes()).length;
  await window_(page).getByRole("button", { name: "Send code" }).click();
  await expect.poll(async () => (await codes()).length).toBeGreaterThan(before);
  const code = (await codes()).at(-1)!.text.match(/\b\d{6}\b/)![0];
  await expect(window_(page).locator('[data-slot="input-otp-slot"]')).toHaveCount(6);
  await expect(window_(page)).toContainText(/New code in \d+ s/);
  if (wrongFirst) {
    await window_(page).getByLabel("Code").fill(code === "000000" ? "111111" : "000000");
    await expect(window_(page)).toContainText("That code did not work.");
    await expect(window_(page).getByLabel("Code")).toBeFocused();
    if (process.env.LOST_SHOTS) await page.screenshot({ path: `${process.env.LOST_SHOTS}/code.png` });
  }
  await window_(page).getByLabel("Code").fill(code);
}

test("A13: signed out, a pressed Save asks for a code over the page, then saves", async ({ page }) => {
  test.setTimeout(600_000);
  const { api, email } = await article(page);
  const address = page.url();
  await title(page).fill("Written while signed out");
  await page.context().clearCookies();
  await saveButton(page).click();
  await expect(window_(page)).toBeVisible();
  // No button holds the focus: typing on cannot answer it.
  await expect(window_(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(window_(page)).toBeVisible();
  // "Not now" holds, the words stay, the line says so; saving again asks again.
  await window_(page).getByRole("button", { name: "Not now" }).click();
  await expect(line(page)).toContainText("Not saved. Sign in to continue.");
  await expect(title(page)).toHaveValue("Written while signed out");
  await line(page).getByRole("button", { name: "Sign in" }).click();
  await expect(window_(page)).toBeVisible();
  await window_(page).getByRole("button", { name: "Not now" }).click();
  // From the line: after the code, the refused save is sent without another press. A wrong code first leaves the cursor in the boxes.
  await line(page).getByRole("button", { name: "Sign in" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await signInThere(page, email, true);
  await expect(window_(page)).toBeHidden();
  await expect(line(page)).toHaveCount(0);
  await expect(page.getByText("Sign in to continue.")).toHaveCount(0);
  expect(page.url()).toBe(address);
  await expect.poll(async () => { const response = await page.request.get(api); return response.ok() ? JSON.stringify(await response.json()) : ""; }).toContain("Written while signed out");
});

test("A13: a save that runs by itself opens nothing, and a session question that fails never throws the page away", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant, email } = await ministry(page);
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = await (await page.request.post(api, { headers, data: { title: "Signed out" } })).json() as { id: string; pageId: string };
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`, { timeout: 180_000 });
  const editor = page.locator(".docs-prose");
  await expect(editor).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('[data-save-state="saved"]:visible')).toBeVisible();
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 429, body: "{}" }));
  await page.context().clearCookies();
  await editor.click();
  await page.keyboard.type("First words ");
  await expect(line(page)).toContainText("Not saved. Sign in to continue.");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.keyboard.type("typed on");
  await expect(editor).toContainText("First words typed on");
  await expect(page).toHaveURL(new RegExp(`/docs/${doc.id}`));
  await page.unroute("**/api/auth/get-session");
  await line(page).getByRole("button", { name: "Sign in" }).click();
  await signInThere(page, email);
  await expect(window_(page)).toBeHidden();
  await expect.poll(async () => { const response = await page.request.get(`${api}/${doc.id}/pages/${doc.pageId}`); return response.ok() ? JSON.stringify(await response.json()) : ""; }).toContain("First words typed on");
  // The cursor is back in the text.
  await page.keyboard.type(" more");
  await expect(editor).toContainText("First words typed on more");
});

test("A13: a refusal that arrives after signing in is sent again, not a reason to leave", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant, email } = await ministry(page);
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = await (await page.request.post(api, { headers, data: { title: "Late answer" } })).json() as { id: string; pageId: string };
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`, { timeout: 180_000 });
  const editor = page.locator(".docs-prose");
  await expect(editor).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('[data-save-state="saved"]:visible')).toBeVisible();
  // One refused save is answered only after the person has signed in again.
  let hold = false, release = () => {}, held = false;
  const released = new Promise<void>((done) => { release = done; });
  await page.route(`**${api}/${doc.id}/pages/${doc.pageId}`, async (route) => {
    if (route.request().method() !== "PATCH" || !hold) return route.continue();
    hold = false;
    const refused = await route.fetch();
    held = true;
    await released;
    await route.fulfill({ response: refused });
  });
  await page.context().clearCookies();
  await editor.click();
  await page.keyboard.type("Before the line ");
  await expect(line(page)).toContainText("Not saved. Sign in to continue.");
  hold = true;
  await page.keyboard.type("and after it");
  await expect.poll(() => held).toBe(true);
  await line(page).getByRole("button", { name: "Sign in" }).click();
  await signInThere(page, email);
  await expect(window_(page)).toBeHidden();
  release();
  await expect.poll(async () => { const response = await page.request.get(`${api}/${doc.id}/pages/${doc.pageId}`); return response.ok() ? JSON.stringify(await response.json()) : ""; }).toContain("Before the line and after it");
  await page.waitForTimeout(1_000);
  await expect(page).toHaveURL(new RegExp(`/docs/${doc.id}`));
  await expect(editor).toContainText("Before the line and after it");
});

test("A13: a page that could not ask who it belongs to still signs in only its own person", async ({ page }) => {
  test.setTimeout(600_000);
  await page.route("**/api/auth/get-session", (route) => route.fulfill({ status: 429, body: "{}" }));
  const { email } = await article(page);
  await title(page).fill("Private words");
  await page.context().clearCookies();
  await saveButton(page).click();
  // The page knows from the server whose it is: the code goes to that address, and there is no box for another.
  await expect(window_(page).getByRole("textbox")).toHaveCount(0);
  await signInThere(page, email);
  await expect(window_(page)).toBeHidden();
});

test("A13: another account in a second tab never saves this page's words", async ({ page, browser }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  // The second person: also an admin of the same ministry, so only whose page it is can refuse them.
  const elsewhere = await browser.newContext({ baseURL: origin });
  const second = await elsewhere.newPage(), other = await signIn(second);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  await admin.query("insert into workspace_members (tenant_id, user_id, role_id) select $1, id, 'admin' from users where email = $2", [tenant, other]);
  await admin.end();
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = await (await page.request.post(api, { headers, data: { title: "Two accounts" } })).json() as { id: string; pageId: string };
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`, { timeout: 180_000 });
  const editor = page.locator(".docs-prose");
  await expect(editor).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('[data-save-state="saved"]:visible')).toBeVisible();
  // The other account takes over the browser's session, as signing in in a second tab does; this page has not been told anything yet.
  await page.context().clearCookies();
  await page.context().addCookies(await elsewhere.cookies());
  const sent = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes(`/docs/${doc.id}/pages/`));
  await editor.click();
  await page.keyboard.type("Words of the first person");
  expect((await sent).status()).toBe(401);
  await expect(line(page)).toContainText("Not saved. Sign in to continue.");
  await page.keyboard.type(", typed on");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(3_000);
  const stored = async () => JSON.stringify(await (await second.request.get(`${api}/${doc.id}/pages/${doc.pageId}`)).json());
  expect(await stored()).not.toContain("Words of the first person");
  await expect(editor).toContainText("Words of the first person, typed on");
  // The page is drawn again by the server, which now sees the second person: it still belongs to the first.
  const drawn = page.waitForResponse((response) => response.request().headers()["rsc"] === "1" && response.url().includes(`/docs/${doc.id}`));
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  await drawn;
  await page.waitForTimeout(1_000);
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(", and after a refresh");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(4_000);
  expect(await stored()).not.toContain("Words of the first person");
  await elsewhere.close();
});

test("A4: the page builder keeps a colleague's saved text", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant } = await ministry(page);
  const api = `/api/workspaces/${tenant}/link-in-bio`;
  await page.goto(`/workspaces/${tenant}/link-in-bio`, { timeout: 180_000 });
  const rename = async (name: string) => { const profile = await openBioSection(page, "profile"); await profile.getByLabel("Name", { exact: true }).fill(name); await closeBioDrawer(page); };
  // The page exists once something of it is saved.
  await rename("Hill Church page");
  type View = { version: number; draft: { blocks: unknown[] } & Record<string, unknown> };
  const view = async () => await (await page.request.get(api)).json() as View;
  // Wait for this save itself: the page already has a version before it, so a version alone can be read too early and be stale a moment later.
  await expect.poll(async () => JSON.stringify((await view()).draft), { timeout: 60_000 }).toContain("Hill Church page");
  await bioSaved(page);
  const before = await view();
  const colleague = { type: "text", id: "colleag1", hidden: false, tab: (before.draft.tabs as { id: string }[])[0].id, title: "From a colleague", body: "Words saved elsewhere" };
  const other = await page.request.put(api, { headers, data: { version: before.version, definition: { ...before.draft, blocks: [...before.draft.blocks, colleague] } } });
  expect(other.ok(), await other.text()).toBe(true);
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).first().click();
  await bioPublishDrawer(page).getByText("Unlisted: only people with the link").click();
  await expect(bioPublishDrawer(page).getByRole("radio", { name: "Unlisted: only people with the link" })).toBeChecked();
  await closeBioDrawer(page);
  await rename("Hill Church, renamed");
  await expect.poll(async () => JSON.stringify((await view()).draft), { timeout: 60_000 }).toContain("Hill Church, renamed");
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

test("A13: a screen that sends its own requests keeps the words and offers Sign in", async ({ page }) => {
  test.setTimeout(600_000);
  const { email } = await ministry(page);
  await page.goto("/account/profile", { timeout: 180_000 });
  const name = page.locator("#account-name");
  await expect(name).toBeEnabled({ timeout: 180_000 });
  await page.context().clearCookies();
  await name.fill("Written on a screen of its own");
  await name.blur();
  await expect(line(page)).toContainText("Not saved. Sign in to continue.");
  await expect(page).toHaveURL(/\/account\/profile$/);
  await expect(name).toHaveValue("Written on a screen of its own");
  await line(page).getByRole("button", { name: "Sign in" }).click();
  await signInThere(page, email);
  await expect(window_(page)).toBeHidden();
  await expect.poll(async () => { const response = await page.request.get("/api/account/profile"); return response.ok() ? JSON.stringify(await response.json()) : ""; }).toContain("Written on a screen of its own");
});

test("A4: a profile or a new note written on one person's page never lands in another's account", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await ministry(page);
  const elsewhere = await browser.newContext({ baseURL: origin });
  const second = await elsewhere.newPage();
  await signIn(second);
  const theirs = async (url: string) => JSON.stringify(await (await second.request.get(url)).json());
  const takeOver = async () => { await page.context().clearCookies(); await page.context().addCookies(await elsewhere.cookies()); };
  const mine = await page.context().cookies();
  await page.goto("/account/profile", { timeout: 180_000 });
  const name = page.locator("#account-name");
  await expect(name).toBeEnabled({ timeout: 180_000 });
  await takeOver();
  await name.fill("Name typed by the first person");
  await name.blur();
  await expect(line(page)).toBeVisible();
  expect(await theirs("/api/account/profile")).not.toContain("Name typed by the first person");
  await page.context().clearCookies();
  await page.context().addCookies(mine);
  await page.goto("/account/notes/new", { timeout: 180_000 });
  const note = page.locator("[data-note-editor] textarea").first();
  await expect(note).toBeEditable({ timeout: 180_000 });
  await takeOver();
  await note.fill("Note typed by the first person");
  await expect(line(page)).toBeVisible();
  await page.waitForTimeout(3_000);
  expect(await theirs("/api/account/notes")).not.toContain("Note typed by the first person");
  await expect(note).toHaveValue("Note typed by the first person");
  await elsewhere.close();
});

async function community(page: Page) {
  const { email, tenant } = await ministry(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Pastor Daniel Brooks", locale: null, cityRegion: null } })).ok()).toBe(true);
  const slug = `held-${Date.now().toString(36)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const made = await (await page.request.post(endpoint, { headers, data: { name: "Bible Study", slug } })).json();
  const settings = await (await page.request.patch(`${endpoint}/${made.id}`, { headers, data: { version: made.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${endpoint}/${made.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  return { email, slug };
}
const said = (page: Page, body: string) => page.locator("article").getByText(body, { exact: true });
const sendButton = (page: Page) => page.getByRole("button", { name: "Send message", exact: true });
/** The line stands above the field, and its button can be pressed: nothing lies over it, with a phone's keyboard up too. */
async function lineAbove(page: Page, field: Locator) {
  await expect(line(page)).toContainText("Not saved. Sign in to continue.");
  const size = page.viewportSize()!;
  for (const height of size.width < 1024 ? [size.height, 480] : [size.height]) {
    await page.setViewportSize({ width: size.width, height });
    await field.focus();
    expect((await line(page).boundingBox())!.y).toBeLessThan((await field.boundingBox())!.y);
    await line(page).getByRole("button", { name: "Sign in" }).click();
    await window_(page).getByRole("button", { name: "Not now" }).click();
    await expect(window_(page)).toBeHidden();
  }
  await page.setViewportSize(size);
}

for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
  test(`A13: signed out, a community chat and its thread keep their words (${device})`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width, height: 844 });
    const { email, slug } = await community(page);
    await page.goto(`/communities/${slug}/chat`, { timeout: 180_000 });
    if (width < 1024) await page.getByRole("navigation", { name: "Channels" }).getByRole("button", { name: /^General/ }).click();
    const field = page.getByRole("textbox", { name: "Write a message" });
    await field.fill("Good morning, everyone.");
    await sendButton(page).click();
    await expect(said(page, "Good morning, everyone.")).toBeVisible({ timeout: 180_000 });
    await field.fill("Words for the channel");
    await page.context().clearCookies();
    // The next refresh is refused: the chat and the words stay, and the line stands at the field.
    await lineAbove(page, field);
    await expect(field).toHaveValue("Words for the channel");
    await expect(said(page, "Good morning, everyone.")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await sendButton(page).click();
    await signInThere(page, email);
    await expect(window_(page)).toBeHidden();
    await expect(said(page, "Words for the channel")).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    await expect(field).toHaveValue("");

    const morning = page.locator("article").filter({ hasText: "Good morning, everyone." });
    if (width < 1024) await morning.getByRole("button", { name: "Message actions" }).click();
    await morning.getByRole("button", { name: "Reply", exact: true }).click();
    const reply = page.getByRole("textbox", { name: "Reply", exact: true });
    await reply.fill("Words for the thread");
    await page.context().clearCookies();
    await lineAbove(page, reply);
    await expect(reply).toHaveValue("Words for the thread");
    await sendButton(page).last().click();
    await signInThere(page, email);
    await expect(window_(page)).toBeHidden();
    await expect(said(page, "Words for the thread")).toBeVisible();
    await expect(reply).toHaveValue("");
    // Sent once each.
    await page.waitForTimeout(6_000);
    await expect(said(page, "Words for the thread")).toHaveCount(1);
  });

  test(`A13: signed out, a private message keeps its words (${device})`, async ({ page, browser }) => {
    test.setTimeout(600_000);
    const { email, slug } = await community(page);
    const elsewhere = await browser.newContext({ baseURL: origin });
    const ruth = await elsewhere.newPage();
    await signIn(ruth);
    expect((await ruth.request.put("/api/account/profile", { headers, data: { name: "Ruth Adams", locale: null, cityRegion: null } })).ok()).toBe(true);
    await ruth.goto(`/communities/${slug}`, { timeout: 180_000 });
    await ruth.getByRole("button", { name: "Join", exact: true }).click();
    const joining = ruth.getByRole("dialog", { name: /^Join / });
    await joining.getByLabel("I confirm I am 18 or older").click();
    await joining.getByRole("button", { name: "Join", exact: true }).click();
    await expect(joining).toBeHidden();
    await elsewhere.close();

    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto(`/communities/${slug}/messages`, { timeout: 180_000 });
    await page.getByRole("button", { name: "New message", exact: true }).click();
    const compose = page.getByRole("dialog", { name: "New message" });
    await compose.getByRole("textbox", { name: "Search people" }).fill("Ruth");
    await compose.getByRole("button", { name: "Ruth Adams", exact: true }).click();
    await compose.getByRole("textbox", { name: "Write to Ruth Adams" }).fill("Welcome, Ruth.");
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(said(page, "Welcome, Ruth.")).toBeVisible({ timeout: 180_000 });
    await page.setViewportSize({ width, height: 844 });
    const field = page.getByRole("textbox", { name: "Message", exact: true });
    await field.fill("Words for Ruth");
    await page.context().clearCookies();
    await lineAbove(page, field);
    await expect(field).toHaveValue("Words for Ruth");
    await expect(said(page, "Welcome, Ruth.")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await sendButton(page).click();
    await signInThere(page, email);
    await expect(window_(page)).toBeHidden();
    await expect(said(page, "Words for Ruth")).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    await page.waitForTimeout(6_000);
    await expect(said(page, "Words for Ruth")).toHaveCount(1);
  });
}

for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
  test(`A13: Settings says a missing name, says a sign-out once, and saves when back online (${device})`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width, height: 844 });
    const { email } = await ministry(page);
    expect((await page.request.put("/api/account/profile", { headers, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
    const profile = async () => JSON.stringify(await (await page.request.get("/api/account/profile")).json());
    await page.goto("/profile?settings=profile", { timeout: 180_000 });
    const settings = page.getByRole("dialog", { name: "Settings", exact: true });
    const name = settings.getByLabel("Display name");
    await expect(name).toHaveValue("Paul Grant", { timeout: 180_000 });
    await name.fill("");
    await settings.getByLabel("Bio").fill("Serves at Hill Church");
    await expect.poll(profile).toContain("Serves at Hill Church");
    expect(await profile()).toContain("Paul Grant");
    await expect(settings.getByText("Add your name. It is not saved empty.")).toBeVisible();
    await expect(settings.getByText("Changes saved")).toHaveCount(0);
    await name.fill("Paul Grant");
    await expect(settings.getByText("Changes saved")).toBeVisible();

    await page.context().setOffline(true);
    await settings.getByLabel("City").fill("Written offline");
    await expect(settings.getByText("Changes not saved. Try again.")).toBeVisible();
    await page.context().setOffline(false);
    await expect.poll(profile).toContain("Written offline");
    await expect(settings.getByText("Changes saved")).toBeVisible();

    await page.context().clearCookies();
    await settings.getByLabel("Country").fill("Written signed out");
    await expect(line(page)).toHaveCount(1);
    await expect(line(page)).toContainText("Not saved. Sign in to continue.");
    await expect(settings.getByText("Changes not saved. Try again.")).toHaveCount(0);
    await line(page).getByRole("button", { name: "Sign in" }).click();
    await signInThere(page, email);
    await expect(window_(page)).toBeHidden();
    await expect.poll(profile).toContain("Written signed out");
  });
}

for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
  test(`A13: an emptied name on the profile page is never written over while the new one is typed (${device})`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width, height: 844 });
    await ministry(page);
    expect((await page.request.put("/api/account/profile", { headers, data: { name: "Ruth Okafor", locale: null, cityRegion: null } })).ok()).toBe(true);
    const profile = async () => JSON.stringify(await (await page.request.get("/api/account/profile")).json());
    await page.goto("/account/profile", { timeout: 180_000 });
    const name = page.locator("#account-name");
    await expect(name).toBeEnabled({ timeout: 180_000 });
    await name.fill("");
    // Long enough for anything that saves by itself to have run and answered.
    await page.waitForTimeout(4_000);
    await expect(name).toHaveValue("");
    expect(await profile()).toContain("Ruth Okafor");
    await name.pressSequentially("Miriam");
    await name.blur();
    await expect(name).toHaveValue("Miriam");
    await expect.poll(profile).toContain('"name":"Miriam"');
    await expect(name).toHaveValue("Miriam");
  });
}
