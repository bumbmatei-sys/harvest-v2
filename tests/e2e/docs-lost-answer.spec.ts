import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A page save the server stored but whose answer never arrived is this editor's own save; anything written after it by somebody else is still a clash.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

async function openPage(page: Page) {
  await signIn(page, `doc-lost-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = (await (await page.request.post(api, { headers: { origin }, data: { title: "Sunday plan" } })).json()).id as string;
  const pageId = (await (await page.request.get(`${api}/${doc}`)).json()).pages[0].id as string;
  const url = `${api}/${doc}/pages/${pageId}`;
  await page.goto(`/workspaces/${tenant}/docs/${doc}`);
  // Typing starts only once the editor is running (its body is there).
  await expect(page.locator(".ProseMirror:visible").first()).toBeVisible();
  const stored = async () => await (await page.request.get(url)).json() as { title: string; version: number; content: unknown };
  // The next save reaches the server, and its answer never reaches the page.
  let lost = false;
  const loseNext = () => page.route(`**${url}`, async (route) => {
    if (lost || route.request().method() !== "PATCH") return route.fallback();
    lost = true;
    expect((await route.fetch({ headers: { ...await route.request().allHeaders(), connection: "close" } })).ok()).toBe(true);
    await route.abort();
  });
  const state = (name: string) => page.locator(`[data-save-state="${name}"]:visible`).first();
  return { url, stored, loseNext, state, title: page.getByLabel("Page title"), body: page.locator(".ProseMirror:visible").first() };
}

test("words typed after a save with a lost answer are saved, without a clash", async ({ page }) => {
  test.setTimeout(300_000);
  const { stored, loseNext, state, title, body } = await openPage(page);
  await loseNext();
  await title.fill("Easter plan");
  await expect(state("error")).toBeVisible();
  expect((await stored()).title).toBe("Easter plan");
  await body.click();
  await page.keyboard.type("Welcome and first hymn.");
  await expect(state("saved")).toBeVisible();
  expect(JSON.stringify((await stored()).content)).toContain("Welcome and first hymn.");
});

test("a title changed back after a save with a lost answer is stored as shown", async ({ page }) => {
  test.setTimeout(300_000);
  const { stored, loseNext, state, title } = await openPage(page);
  const before = await title.inputValue();
  await loseNext();
  await title.fill("Easter plan");
  await expect(state("error")).toBeVisible();
  await title.fill(before);
  await expect(state("saved")).toBeVisible();
  await expect.poll(async () => (await stored()).title).toBe(before);
});

test("a colleague writing after the lost save is still a clash", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored, loseNext, state, title, body } = await openPage(page);
  await loseNext();
  await title.fill("Easter plan");
  await expect(state("error")).toBeVisible();
  expect((await page.request.patch(url, { headers: { origin }, data: { version: (await stored()).version, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Their words." }] }] } } })).ok()).toBe(true);
  await body.click();
  await page.keyboard.type("My words.");
  await expect(state("conflict")).toBeVisible();
  expect(JSON.stringify((await stored()).content)).toContain("Their words.");
});

test("leaving right after a save with a lost answer still stores what was typed", async ({ page }) => {
  test.setTimeout(300_000);
  const { stored, loseNext, state, title, body } = await openPage(page);
  await loseNext();
  await title.fill("Easter plan");
  await expect(state("error")).toBeVisible();
  await body.click();
  await page.keyboard.type("Typed just before leaving.");
  await page.goto("about:blank");
  await expect.poll(async () => JSON.stringify((await stored()).content)).toContain("Typed just before leaving.");
});

test("when the page cannot be read back, it says the save failed, not that somebody else changed it", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored, loseNext, state, title, body } = await openPage(page);
  await loseNext();
  let unreadable = true;
  await page.route(`**${url}`, async (route) => {
    if (route.request().method() !== "GET" || !unreadable) return route.fallback();
    unreadable = false; return route.abort();
  });
  await title.fill("Easter plan");
  await expect(state("error")).toBeVisible();
  await body.click();
  await page.keyboard.type("Welcome.");
  await expect.poll(() => unreadable).toBe(false);
  await expect(state("error")).toBeVisible();
  await expect(page.getByText(/changed|reload/i)).toHaveCount(0);
  await page.keyboard.type(" First hymn.");
  await expect(state("saved")).toBeVisible();
  expect(JSON.stringify((await stored()).content)).toContain("Welcome. First hymn.");
});
