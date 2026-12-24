import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Nothing typed or removed in the phone course builder may be lost, and nothing may be deleted without a yes.
test("phone: untitled lessons, undo, duplicates, publishing and changes to a published course", async ({ page }) => {
  test.setTimeout(400_000);
  page.setDefaultTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `save-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", title: "Foundations", slug: `save-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", labels: { level: null, section: null, lesson: null }, sections: [] } })).json()).id as string;
  const read = async () => (await (await page.request.get(`/api/workspaces/${tenant}/catalog/${id}`)).json()) as { state: string; lessons: { id: string; title: string; published: boolean }[] };
  const screen = page.locator("[data-builder-screen]:not([data-lesson-screen])"), lesson = page.locator("[data-lesson-screen]");
  const saved = (scope: typeof lesson) => expect(scope.getByRole("status").first()).toHaveText("Saved", { timeout: 60_000 });
  const rows = screen.locator("[data-builder-block]");
  const open = async (at: number) => { await screen.locator("[data-builder-open]").nth(at).click(); await expect(lesson).toBeVisible(); };
  const back = async () => { await page.locator("[data-lesson-screen]").getByRole("button", { name: "Back" }).click(); };
  const action = async (name: string) => { await lesson.getByRole("button", { name: "Lesson actions" }).click(); await page.getByRole("menuitem", { name }).click(); };
  await page.goto(`/workspaces/${tenant}/products/${id}`);

  // A lesson with no title is saved under its number, and stays after a reload.
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="text"]').click();
  await lesson.getByRole("switch", { name: "Visible to learners" }).click();
  await saved(lesson);
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Lesson 1");

  // Undo after the removal was already saved brings the lesson back.
  await open(0);
  await action("Remove");
  await expect.poll(async () => (await read()).lessons.length, { timeout: 30_000 }).toBe(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await read()).lessons.length, { timeout: 30_000 }).toBe(1);
  // And the course still saves afterwards.
  await open(0);
  await lesson.getByLabel("Lesson title").fill("Welcome");
  await saved(lesson);
  await back();
  expect((await read()).lessons[0].title).toBe("Welcome");

  // Duplicating the same lesson twice keeps both copies.
  for (const count of [2, 3]) {
    await open(0);
    await action("Duplicate");
    await saved(lesson);
    await back();
    await expect.poll(async () => (await read()).lessons.length, { timeout: 30_000 }).toBe(count);
  }
  const before = (await read()).lessons.map((row) => row.id);

  // Publish names what stops it, and the line opens that lesson.
  await open(1);
  await action("Add a video");
  await lesson.getByLabel("Video link").fill("https://example.com/not-a-video");
  await back();
  await page.locator("[data-builder-publish]").click();
  const problem = page.locator("[data-builder-problems]").getByRole("button", { name: /Lesson 2/ });
  await problem.click();
  await expect(lesson.getByLabel("Lesson title")).toHaveValue(/Welcome|copy/);
  await lesson.getByLabel("Video link").fill("");
  await back();

  // Publishing straight after typing, while the autosave is still on its way, keeps every lesson and its identity.
  await open(0);
  await lesson.getByLabel("Lesson title").fill("Why we gather");
  await back();
  await page.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-confirm]").click();
  await expect.poll(async () => (await read()).state, { timeout: 60_000 }).toBe("published");
  expect((await read()).lessons.map((row) => row.id)).toEqual(before);

  // A published course says when something is not saved, and saves it by its button.
  await open(0);
  await lesson.getByLabel("Lesson title").fill("Why we meet");
  await expect(lesson.getByRole("status").first()).toHaveText("Not saved yet");
  await lesson.locator("[data-lesson-save]").click();
  await saved(lesson);
  expect((await read()).lessons[0].title).toBe("Why we meet");

  // With the cursor in the text the writing bar is up: Save sits in the header, and a tap on it saves.
  await lesson.getByRole("textbox", { name: "Write the lesson" }).click();
  await page.keyboard.type("Typed with the bar up");
  await expect(lesson.locator("[data-lesson-save-top]")).toBeVisible();
  await lesson.locator("[data-lesson-save-top]").click();
  await expect.poll(async () => JSON.stringify((await read()).lessons[0]), { timeout: 30_000 }).toContain("Typed with the bar up");

  // What is typed while a save is on its way stays, and counts as not saved yet.
  await page.route(`**/catalog/${id}`, async (route) => { if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 2_500)); await route.continue(); });
  await lesson.getByLabel("Lesson title").fill("While saving");
  await lesson.locator("[data-lesson-save]").click();
  await lesson.getByLabel("Lesson title").pressSequentially(" and more");
  await expect.poll(async () => (await read()).lessons[0].title, { timeout: 30_000 }).toBe("While saving");
  await expect(lesson.getByRole("status").first()).toHaveText("Not saved yet", { timeout: 30_000 });
  await expect(lesson.getByLabel("Lesson title")).toHaveValue("While saving and more");
  await page.unroute(`**/catalog/${id}`);
  await lesson.locator("[data-lesson-save]").click();
  await saved(lesson);
  expect((await read()).lessons[0].title).toBe("While saving and more");

  // Removing from a published course asks first; nothing is deleted before the yes, and hiding keeps the lesson.
  await action("Remove");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("progress");
  expect((await read()).lessons).toHaveLength(3);
  await dialog.getByRole("button", { name: "Hide it instead" }).click();
  // Hiding the only visible lesson of a published course cannot be saved, and says why.
  await lesson.locator("[data-lesson-save]").click();
  await expect(page.getByRole("alert").filter({ hasText: "at least one lesson" })).toBeVisible();
  expect((await read()).lessons.map((row) => row.published)).toContain(true);
  expect((await read()).lessons).toHaveLength(3);

  // Published once in this visit and taken back to draft: removing still asks.
  await back();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Back to draft" }).click();
  await expect.poll(async () => (await read()).state, { timeout: 30_000 }).toBe("draft");
  // The hidden lesson is then saved with the draft.
  await expect.poll(async () => (await read()).lessons.map((row) => row.published), { timeout: 30_000 }).toEqual([false, false, false]);
  await open(1);
  await action("Remove");
  await expect(dialog).toContainText("progress");
  expect((await read()).lessons).toHaveLength(3);
  await dialog.getByRole("button", { name: "Cancel" }).click();
});
