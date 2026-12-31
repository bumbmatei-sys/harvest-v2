import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Words in a course or product that could not be stored are never called saved, and closing over them does not drop them. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const headers = { origin };
/** What the drawer says when a save is refused or fails. */
const refused = /record changed|went wrong|Could not connect|could not/i;
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/lessons-sales-words-shots";
async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
    await settleForAxe(page);
    await page.screenshot({ path: `${shots}/${name}-${page.viewportSize()!.width}-${scheme}.png` });
  }
}
const ministry = async (page: Page) => { await signIn(page); return (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string; };

/** A product with its sales drawer open. */
async function sales(page: Page) {
  const tenant = await ministry(page);
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "download", title: "Family prayer guide", slug: `guide-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", fileIds: [] } })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const open = async () => expect(async () => { await page.locator('[data-builder-screen] [data-builder-section="sales"]').click({ timeout: 2_000 }); await expect(page.locator("#sales-subtitle")).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  await open();
  const stored = async () => (await (await page.request.get(`/api/workspaces/${tenant}/catalog/${made.id}/landing`)).json()) as { landing: { subtitle: string; faq: { question: string; answer: string }[] } };
  return { drawer: page.locator('[data-builder-panel="sales"]'), stored, open };
}

test("a question without its answer is not called saved, and closing over it asks", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored } = await sales(page);
  await drawer.getByRole("button", { name: "Add question" }).click();
  await drawer.getByLabel("Question 1", { exact: true }).fill("How long does it take?");
  await expect(drawer.getByText("Not saved until it has both a question and an answer.")).toBeVisible();
  await look(page, "half-question");
  await drawer.locator("#sales-subtitle").fill("Ten minutes a day");
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("Ten minutes a day");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: /Keep/ }).click();
  await expect(drawer.getByLabel("Question 1", { exact: true })).toHaveValue("How long does it take?");
  await drawer.getByLabel("Answer 1", { exact: true }).fill("About six weeks.");
  await expect.poll(async () => (await stored()).landing.faq).toEqual([{ question: "How long does it take?", answer: "About six weeks." }]);
  await expect(drawer.getByText("Not saved until it has both a question and an answer.")).toHaveCount(0);
});

test("closing the drawer while a save is on its way keeps the newer words", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored } = await sales(page);
  let sent = 0;
  await page.route("**/landing", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    sent++;
    await new Promise((done) => setTimeout(done, 2_500));
    await route.continue();
  });
  await drawer.locator("#sales-subtitle").fill("The first words");
  await expect.poll(() => sent).toBe(1);
  await drawer.locator("#sales-subtitle").fill("The first words, and more");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await expect(drawer).toBeHidden();
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("The first words, and more");
});

test("closing the tab before the sales page has saved asks", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer } = await sales(page);
  const asks = () => page.evaluate(() => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
  expect(await asks()).toBe(false);
  await page.route("**/landing", async (route) => { if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 4_000)); await route.continue(); });
  await drawer.locator("#sales-subtitle").fill("Only on this screen so far");
  expect(await asks()).toBe(true);
  await expect.poll(asks).toBe(false);
});

test("a lesson too long to store is named, and saving goes on once it is shorter", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const tenant = await ministry(page);
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Talk with God." }] }] };
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", title: "Walking with God", slug: `walk-${randomUUID().slice(0, 8)}`, visibility: "listed", lessons: [{ title: "Prayer", body, published: true }] } })).json() as { id: string };
  const stored = async () => (await (await page.request.get(`/api/workspaces/${tenant}/catalog/${made.id}`)).json()) as { title: string; lessons: { body: unknown }[] };
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  await expect(async () => { await page.locator("[data-builder-open]").first().click({ timeout: 2_000 }); await expect(page.locator(".ProseMirror").first()).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  const text = page.locator(".ProseMirror").first();
  await text.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" word".repeat(6_000));
  await expect(page.locator("[data-sonner-toast]")).toContainText("Not saved: “Prayer” is too long.");
  await look(page, "lesson-too-long");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-sonner-toast]")).toBeInViewport();
  await look(page, "lesson-too-long");
  await page.setViewportSize({ width: 1440, height: 900 });
  await text.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Short again.");
  await expect.poll(async () => JSON.stringify((await stored()).lessons[0].body)).toContain("Short again.");
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
});

/** The first save takes two seconds; `then` answers the one asked for after it. Closing the drawer happens in between. */
async function closeDuringSave(page: Page, drawer: ReturnType<Page["locator"]>, answer: "second fails" | "first is lost") {
  let sent = 0;
  await page.route("**/landing", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    const at = ++sent;
    if (at === 1) {
      await new Promise((done) => setTimeout(done, 2_000));
      if (answer === "second fails") return route.continue();
      await route.fetch();
      return route.abort();
    }
    return answer === "second fails" && at === 2 ? route.fulfill({ status: 500, json: { error: "synthetic" } }) : route.continue();
  });
  await drawer.locator("#sales-subtitle").fill("One");
  await expect.poll(() => sent).toBe(1);
  await drawer.locator("#sales-subtitle").fill("One and two");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await expect(drawer).toBeHidden();
}

test("a save that fails after the drawer closed keeps the words, says so and can be tried again", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored } = await sales(page);
  await closeDuringSave(page, drawer, "second fails");
  const message = page.locator("[data-sonner-toast]").filter({ hasText: "The sales page is not saved." });
  await expect(message).toBeVisible();
  expect((await stored()).landing.subtitle).toBe("One");
  await expect(page.locator("[data-builder-screen]").getByRole("status").first()).toHaveText(/^Not saved/);
  await look(page, "sales-not-saved");
  await message.getByRole("button", { name: "Try again" }).click();
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("One and two");
  await expect(message).toHaveCount(0);
});

test("after a save that failed behind the closed drawer, opening it again shows the kept words and stores them", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored, open } = await sales(page);
  await closeDuringSave(page, drawer, "second fails");
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "The sales page is not saved." })).toBeVisible();
  await open();
  await expect(drawer.locator("#sales-subtitle")).toHaveValue("One and two");
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("One and two");
});

test("discarding words that could not be saved really drops them", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored, open } = await sales(page);
  await page.route("**/landing", (route) => route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: "synthetic" } }) : route.continue());
  await drawer.locator("#sales-subtitle").fill("Words let go");
  await expect(drawer.getByText(refused).first()).toBeVisible();
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(drawer).toBeHidden();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "The sales page is not saved." })).toHaveCount(0);
  await open();
  await expect(drawer.locator("#sales-subtitle")).toHaveValue("");
  expect((await stored()).landing.subtitle).toBe("");
});

test("a lost answer after the drawer closed is not a clash, and the newest words are stored", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored, open } = await sales(page);
  await closeDuringSave(page, drawer, "first is lost");
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("One and two");
  await open();
  await expect(drawer.locator("#sales-subtitle")).toHaveValue("One and two");
  await expect(drawer.getByText(refused)).toHaveCount(0);
});

test("a drawer opened while the closing save runs has the newest words and keeps saving", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored, open } = await sales(page);
  await page.route("**/landing", async (route) => { if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 2_500)); await route.continue(); });
  await drawer.locator("#sales-subtitle").fill("Typed just before closing");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await expect(drawer).toBeHidden();
  await open();
  await expect(drawer.locator("#sales-subtitle")).toHaveValue("Typed just before closing");
  await drawer.locator("#sales-subtitle").fill("And typed after reopening");
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("And typed after reopening");
  await expect(drawer.getByText(refused)).toHaveCount(0);
});

test("a lost answer with the drawer open is not a clash", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, stored } = await sales(page);
  let lose = true;
  await page.route("**/landing", async (route) => {
    if (route.request().method() !== "PUT" || !lose) return route.continue();
    lose = false;
    await route.fetch();
    await route.abort();
  });
  await drawer.locator("#sales-subtitle").fill("Stored, but no answer");
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("Stored, but no answer");
  await drawer.locator("#sales-subtitle").fill("Typed after the lost answer");
  await expect.poll(async () => (await stored()).landing.subtitle).toBe("Typed after the lost answer");
  await expect(drawer.getByText(refused)).toHaveCount(0);
});

test("leaving a draft saves it first and asks nothing; it asks only when it cannot be saved", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const tenant = await ministry(page);
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "download", title: "Family prayer guide", slug: `guide-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", fileIds: [] } })).json() as { id: string };
  const stored = async () => ((await (await page.request.get(`/api/workspaces/${tenant}/catalog/${made.id}`)).json()) as { title: string }).title;
  const title = page.locator("#builder-title");
  const away = () => page.locator(`a[href="/workspaces/${tenant}/products"]:visible`).first().click();
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  await expect(page.locator("[data-hydrated=true]").first()).toBeAttached();
  await title.fill("Left at once");
  await away();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await stored()).toBe("Left at once");
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  await expect(page.locator("[data-hydrated=true]").first()).toBeAttached();
  await page.route(`**/catalog/${made.id}`, (route) => route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: "synthetic" } }) : route.continue());
  await title.fill("Cannot be saved");
  await away();
  await expect(page.getByRole("alertdialog")).toBeVisible();
});

for (const restore of ["goes through", "fails too"] as const) {
  test(`"Discard" while a save is running: the old page goes back after it, and ${restore === "goes through" ? "is what the public sees" : "a failure to put it back is not called saved"}`, async ({ page }) => {
    test.setTimeout(600_000);
    const tenant = await ministry(page), slug = `walk-${randomUUID().slice(0, 8)}`;
    const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Talk with God." }] }] };
    const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", slug, title: "Walking with God", visibility: "listed", lessons: [{ title: "Prayer", body, published: true }] } })).json() as { id: string; version: number };
    expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${made.id}/state`, { headers, data: { version: made.version, state: "published" } })).status()).toBe(200);
    const api = `/api/workspaces/${tenant}/catalog/${made.id}/landing`;
    const stored = async () => ((await (await page.request.get(api)).json()) as { landing: { subtitle: string } }).landing.subtitle;
    await page.goto(`/workspaces/${tenant}/products/${made.id}`);
    const drawer = page.locator('[data-builder-panel="sales"]'), subtitle = page.locator("#sales-subtitle"), message = page.locator("[data-sonner-toast]").filter({ hasText: "The sales page is not saved." });
    const open = async () => expect(async () => { await page.locator('[data-builder-screen] [data-builder-section="sales"]').click({ timeout: 2_000 }); await expect(subtitle).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
    await open();
    let sent = 0;
    await page.route("**/landing", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      const at = ++sent;
      if (at === 1) return route.fulfill({ status: 500, json: { error: "synthetic" } });
      if (at === 2) { await new Promise((done) => setTimeout(done, 3_000)); return route.continue(); }
      return restore === "fails too" ? route.fulfill({ status: 500, json: { error: "synthetic" } }) : route.continue();
    });
    await subtitle.fill("Words let go");
    await expect(drawer.getByText(refused).first()).toBeVisible();
    await subtitle.fill("Words let go, and more");
    await expect.poll(() => sent).toBe(2);
    await drawer.locator("[data-sheet-dismiss]").first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
    await expect(drawer).toBeHidden();
    await expect.poll(() => sent).toBeGreaterThanOrEqual(3);
    if (restore === "goes through") {
      await expect.poll(stored).toBe("");
      await expect(message).toHaveCount(0);
      const visitor = await page.context().browser()!.newContext({ baseURL: origin });
      const reader = await visitor.newPage();
      await reader.goto(`/courses/${slug}`);
      await expect(reader.getByRole("heading", { level: 1, name: "Walking with God" })).toBeVisible();
      await expect(reader.getByText("Words let go")).toHaveCount(0);
      await visitor.close();
    } else {
      await expect(message).toBeVisible();
      await expect(page.locator("[data-builder-screen]").getByRole("status").first()).not.toHaveText(/^Saved/);
    }
    await open();
    await expect(subtitle).toHaveValue("");
  });
}
