import { randomUUID } from "node:crypto";
import { loseAnswer, saidLost } from "./helpers/lose-answer";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// docs/plans/done-twice.md: the server did it, the answer was lost, and the person presses again or closes the window.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${api}${path}`, { headers: { origin, "idempotency-key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  const get = async <T>(path: string) => (await (await page.request.get(`${api}${path}`)).json()) as T;
  return { tenant, post, get };
}

const ready = async (page: Page, url: string) => { await page.goto(url); await page.waitForLoadState("networkidle"); };

test("a recurring gift pressed again after a lost answer is one schedule", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, get } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/recurring`);
  await loseAnswer(page, /\/giving\/recurrences$/);
  await page.getByRole("button", { name: "Add recurring gift" }).first().click();
  const form = page.getByRole("dialog", { name: "Add a recurring gift" });
  await form.getByLabel("Name", { exact: true }).fill("Daniel Synthetic");
  await form.getByLabel("Amount").fill("40");
  await form.getByRole("button", { name: "Add recurring gift" }).click();
  await expect(form).toContainText(saidLost);
  await form.getByRole("button", { name: "Add recurring gift" }).click();
  await expect(form).toBeHidden();
  expect((await get<{ schedules: unknown[] }>("/giving/recurrences")).schedules).toHaveLength(1);
});

test("a gift whose answer was lost is on the list when the window closes", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/gifts`);
  await loseAnswer(page, /\/giving\/gifts$/);
  await page.getByRole("button", { name: "Record gift" }).first().click();
  const form = page.getByRole("dialog", { name: "Record gift" });
  await form.locator("#qg-amount").fill("37");
  await form.getByRole("checkbox").first().check();
  await form.getByRole("button", { name: "Record gift" }).click();
  await expect(form).toContainText("No answer came back");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.locator("main")).toContainText("$37");
});

test("a gift corrected after a lost answer is refused, not recorded a second time", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, get } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/gifts`);
  await loseAnswer(page, /\/giving\/gifts$/);
  await page.getByRole("button", { name: "Record gift" }).first().click();
  const form = page.getByRole("dialog", { name: "Record gift" });
  await form.locator("#qg-amount").fill("37");
  await form.getByRole("checkbox").first().check();
  await form.getByRole("button", { name: "Record gift" }).click();
  await expect(form).toContainText("No answer came back");
  await form.locator("#qg-amount").fill("73");
  await form.getByRole("button", { name: "Record gift" }).click();
  await expect(form).toContainText("An earlier try was saved with other details. Check the list");
  expect((await get<{ count: number }>("/giving/gifts")).count).toBe(1);
});

test("the same gift entered again after a lost answer and a closed window is asked about first", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, get } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/gifts`);
  await loseAnswer(page, /\/giving\/gifts$/);
  const form = page.getByRole("dialog", { name: "Record gift" }), question = page.getByRole("alertdialog", { name: "This gift may already be recorded." });
  const enter = async () => {
    await page.getByRole("button", { name: "Record gift" }).first().click();
    await form.locator("#qg-amount").fill("37");
    await form.getByRole("checkbox").first().check();
    await form.getByRole("button", { name: "Record gift" }).click();
  };
  await enter();
  await expect(form).toContainText("No answer came back");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(form).toBeHidden();
  await enter();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(form).toBeVisible();
  expect((await get<{ count: number }>("/giving/gifts")).count).toBe(1);
  await form.getByRole("button", { name: "Record gift" }).click();
  await question.getByRole("button", { name: "Record another" }).click();
  await expect(form).toBeHidden();
  expect((await get<{ count: number }>("/giving/gifts")).count).toBe(2);
});

test("a pledge entered again after a lost answer is asked about, and a corrected one says an earlier try was saved", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post } = await ministry(page);
  await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" });
  await ready(page, `/workspaces/${tenant}/giving/pledges`);
  const drawer = page.locator("[data-pledge-new-drawer]"), add = drawer.getByRole("button", { name: "Add", exact: true });
  const enter = async (name: string, amount: string) => {
    await page.locator("[data-pledge-new]:visible").first().click();
    await drawer.getByLabel("Or type a name").fill(name);
    await drawer.getByLabel("Amount").fill(amount);
    await add.click();
  };
  await loseAnswer(page, /\/pledges$/);
  await enter("Paul Synthetic", "75");
  await expect(drawer).toContainText(saidLost);
  await drawer.getByLabel("Amount").fill("57");
  await add.click();
  await expect(drawer).toContainText("An earlier try was saved with other details. Check the list");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(drawer).toHaveCount(0);
  await enter("Paul Synthetic", "75");
  const question = page.getByRole("alertdialog", { name: "This pledge may already be recorded." });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(drawer).toBeVisible();
  await expect(page.locator('[data-pledge="Paul Synthetic"]')).toHaveCount(1);
});

test("after Cancel at the question the sheet still says what is wrong with the next press", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/recurring`);
  await loseAnswer(page, /\/giving\/recurrences$/);
  const form = page.getByRole("dialog", { name: "Add a recurring gift" });
  const enter = async () => {
    await page.getByRole("button", { name: "Add recurring gift" }).first().click();
    await form.getByLabel("Name", { exact: true }).fill("Daniel Synthetic");
    await form.getByLabel("Amount").fill("40");
    await form.getByRole("button", { name: "Add recurring gift" }).click();
  };
  await enter();
  await expect(form).toContainText(saidLost);
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(form).toBeHidden();
  await enter();
  const question = page.getByRole("alertdialog", { name: "This recurring gift may already be recorded." });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await form.getByLabel("Amount").fill("abc");
  await form.getByRole("button", { name: "Add recurring gift" }).click();
  await expect(form).toContainText("Enter an amount like 125");
});

test("a refused second press does not forget the gift that got no answer", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/gifts`);
  await loseAnswer(page, /\/giving\/gifts$/);
  const form = page.getByRole("dialog", { name: "Record gift" });
  const enter = async () => {
    await page.getByRole("button", { name: "Record gift" }).first().click();
    await form.locator("#qg-amount").fill("37");
    await form.getByRole("checkbox").first().check();
    await form.getByRole("button", { name: "Record gift" }).click();
  };
  await enter();
  await expect(form).toContainText("No answer came back");
  await page.route(/\/giving\/gifts$/, (route) => route.request().method() === "POST" ? route.fulfill({ status: 429, json: { error: "Too many tries" } }) : route.fallback(), { times: 1 });
  await form.getByRole("button", { name: "Record gift" }).click();
  await expect(form).toContainText("Something went wrong");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(form).toBeHidden();
  await enter();
  await expect(page.getByRole("alertdialog", { name: "This gift may already be recorded." })).toBeVisible();
});

test("the new pledge drawer stays while its save is on the way", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post } = await ministry(page);
  await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" });
  await ready(page, `/workspaces/${tenant}/giving/pledges`);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/pledges$/, async (route) => { if (route.request().method() === "POST") await held; await route.continue(); });
  await page.locator("[data-pledge-new]:visible").first().click();
  const drawer = page.locator("[data-pledge-new-drawer]");
  await drawer.getByLabel("Or type a name").fill("Paul Synthetic");
  await drawer.getByLabel("Amount").fill("75");
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(drawer.locator("[data-sheet-dismiss]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(drawer).toBeVisible();
  release();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('[data-pledge="Paul Synthetic"]')).toHaveCount(1);
});

test("an expense whose answer was lost is on the list when the sheet closes, and pressing again is safe", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post } = await ministry(page);
  const project = (await post("/campaigns", { name: "Youth nights", type: "local_outreach" })).id;
  await ready(page, `/workspaces/${tenant}/giving/ledger?project=${project}`);
  await loseAnswer(page, /\/budget\/expenses$/);
  await page.getByRole("button", { name: "Record expense" }).click();
  const sheet = page.locator("[data-money-sheet]");
  await sheet.getByLabel(/^Amount/).fill("12");
  await sheet.getByLabel("Description").fill("Synthetic chairs");
  await sheet.getByRole("button", { name: "Record expense" }).click();
  await expect(sheet).toContainText(saidLost);
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.locator("[data-money-list]:visible button", { hasText: "Synthetic chairs" })).toHaveCount(1);
});

test("a pledge whose answer was lost is on the list when the drawer closes, and pressing again adds one", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post } = await ministry(page);
  await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" });
  await ready(page, `/workspaces/${tenant}/giving/pledges`);
  await loseAnswer(page, /\/pledges$/);
  await page.locator("[data-pledge-new]:visible").first().click();
  const drawer = page.locator("[data-pledge-new-drawer]");
  await drawer.getByLabel("Or type a name").fill("Paul Synthetic");
  await drawer.getByLabel("Amount").fill("75");
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(drawer).toContainText(saidLost);
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('[data-pledge="Paul Synthetic"]')).toHaveCount(1);
});

test("a reminder pressed again after a lost answer is one task", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { tenant, get } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/home`);
  await loseAnswer(page, /\/crm\/tasks$/);
  await page.locator("[data-phone-create]").click();
  await page.locator('[data-create-kind="reminder"]').click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Remind me to").fill("Order the welcome packs");
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toContainText(saidLost);
  await form.getByRole("button", { name: "Save reminder" }).click();
  await expect(form).toBeHidden();
  expect((await get<{ tasks: { title: string }[] }>("/crm/tasks")).tasks.filter((task) => task.title === "Order the welcome packs")).toHaveLength(1);
});

test("a person with only a name, and a note on them, pressed again after a lost answer are one each", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, get } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/crm/people`);
  await loseAnswer(page, /\/contacts$/);
  await page.getByRole("button", { name: "Add person" }).first().click();
  const form = page.getByRole("dialog", { name: "New person" });
  await form.getByLabel("Full name").fill("Nora Synthetic");
  await form.getByRole("button", { name: "Save person" }).click();
  await expect(form).toContainText(saidLost);
  await form.getByRole("button", { name: "Save person" }).click();
  await expect(page).toHaveURL(/\/crm\/people\/[0-9a-f-]{36}$/);
  expect((await get<{ rows: { name: string }[] }>("/contacts")).rows.filter((one) => one.name === "Nora Synthetic")).toHaveLength(1);
  await page.waitForLoadState("networkidle");
  await loseAnswer(page, /\/crm\/notes$/);
  const note = page.getByRole("textbox", { name: "New note" });
  await note.fill("Synthetic note about Sunday");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText(saidLost)).toBeVisible();
  // The list behind was read again: the note is already in it, and pressing again adds no second one.
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(note).toHaveValue("");
  await expect(page.locator("main p", { hasText: "Synthetic note about Sunday" })).toHaveCount(1);
});

// The note box and the Docs list stay on the page, so a lost answer must not hold the next, different save to the first one's key.
test("after a lost answer a different note, and a document in another folder, save", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post, get } = await ministry(page);
  const person = await post("/contacts", { name: "Nils Synthetic" });
  await ready(page, `/workspaces/${tenant}/crm/people/${person.id}`);
  await loseAnswer(page, /\/crm\/notes$/);
  const note = page.getByRole("textbox", { name: "New note" }), add = page.getByRole("button", { name: "Add note" });
  await note.fill("First synthetic note");
  await add.click();
  await expect(page.getByText(saidLost)).toBeVisible();
  await expect(note).toHaveValue("First synthetic note");
  await note.fill("Second synthetic note");
  await add.click();
  await expect(note).toHaveValue("");
  for (const words of ["First synthetic note", "Second synthetic note"]) await expect(page.locator("main p", { hasText: words })).toHaveCount(1);

  await post("/docs/folders", { name: "Sunday plans", parentId: null });
  await ready(page, `/workspaces/${tenant}/docs`);
  await loseAnswer(page, /\/workspaces\/[0-9a-f-]{36}\/docs$/);
  const blank = async () => { await page.getByRole("button", { name: "New", exact: true }).click(); await page.getByRole("menuitem", { name: "Blank doc" }).click(); };
  await blank();
  await expect(page.getByText(saidLost)).toBeVisible();
  // Opened from its card, so the list keeps what it knows.
  await page.getByTestId("doc-folder-card").getByRole("link").first().click();
  await expect(page).toHaveURL(/folder=/);
  await blank();
  await expect(page).toHaveURL(/\/docs\/[0-9a-f-]{36}/);
  const id = page.url().split("/docs/")[1]!.split("?")[0];
  expect((await get<{ folderId: string | null }>(`/docs/${id}`)).folderId).not.toBeNull();
});

test("a shift and a new document pressed again after a lost answer are one each", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, get } = await ministry(page);
  await page.request.post(`/api/workspaces/${tenant}/volunteers`, { headers: { origin }, data: { action: "role", name: "Welcome team", description: "", department: null, people: [] } });
  await ready(page, `/workspaces/${tenant}/volunteers?tab=rota`);
  await loseAnswer(page, /\/volunteers$/);
  await page.locator("[data-volunteers-add]").click();
  const form = page.getByRole("dialog", { name: "New shift" });
  await form.getByLabel("Title").fill("Sunday welcome");
  await form.getByLabel("Start time").fill("09:00");
  await form.getByLabel("End time").fill("11:00");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(saidLost)).toBeVisible();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(page.locator('[data-shift-row="Sunday welcome"]')).toHaveCount(1);

  await ready(page, `/workspaces/${tenant}/docs`);
  await loseAnswer(page, /\/workspaces\/[0-9a-f-]{36}\/docs$/);
  const blank = async () => { await page.getByRole("button", { name: "New", exact: true }).click(); await page.getByRole("menuitem", { name: "Blank doc" }).click(); };
  await blank();
  await expect(page.getByText(saidLost)).toBeVisible();
  await blank();
  await expect(page).toHaveURL(/\/docs\/[0-9a-f-]{36}/);
  const list = await get<{ docs?: unknown[]; items?: unknown[] }>("/docs");
  expect(list.docs ?? list.items).toHaveLength(1);
});

// A dead connection: the request neither fails nor answers. The clock is moved past the limit.
test("a pledge save that gets no answer asks nothing on Back, and ends with a message", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { tenant, post } = await ministry(page);
  await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" });
  await page.clock.install();
  await ready(page, `/workspaces/${tenant}/giving/pledges`);
  await page.route(/\/pledges$/, (route) => { if (route.request().method() !== "POST") return route.continue(); });
  await page.locator("[data-pledge-new]:visible").first().click();
  const drawer = page.locator("[data-pledge-new-drawer]"), add = drawer.getByRole("button", { name: "Add", exact: true });
  await drawer.getByLabel("Or type a name").fill("Paul Synthetic");
  await drawer.getByLabel("Amount").fill("75");
  await add.click();
  await expect(add).toBeDisabled();
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(drawer).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(drawer).toContainText(saidLost);
  await expect(add).toBeEnabled();
  await expect(drawer.getByLabel("Or type a name")).toHaveValue("Paul Synthetic");
  await expect(drawer.locator("[data-sheet-dismiss]")).toBeVisible();
});
