import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Words in a course or product that could not be stored are never called saved, and closing over them does not drop them. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const headers = { origin };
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
