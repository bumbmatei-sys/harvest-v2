import { randomUUID } from "node:crypto";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

// Lost words, part 2b: typed words are still there after the ordinary thing a person does next. Synthetic records only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const releaseAfter = releaseSocialConnectionsAfterEach();
const headers = { origin };
const ministry = async (page: Parameters<typeof signIn>[0]) => (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

test("A6 social post: duplicating another draft keeps the post being written", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page);
  releaseAfter(tenant);
  expect((await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).status()).toBe(201);
  const summaries = async () => ((await (await page.request.get(`/api/workspaces/${tenant}/social/drafts?limit=20`)).json()) as { drafts: { summary: string }[] }).drafts.map((draft) => draft.summary);
  const compose = `/workspaces/${tenant}/social/compose`;
  await page.goto(compose);
  await page.getByLabel("Post text").fill("The older draft.");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Save draft" }).click();
  await expect.poll(summaries).toEqual(["The older draft."]);
  await page.goto(compose);
  await page.getByLabel("Post text").fill("The post I am writing now.");
  await page.getByTestId("composer-header").getByRole("button", { name: /^Drafts/ }).click();
  await page.getByRole("dialog").getByRole("listitem").filter({ hasText: "The older draft." }).getByRole("button", { name: "Duplicate" }).click();
  await expect(page).toHaveURL(/\?draft=/);
  await expect.poll(summaries).toContain("The post I am writing now.");
});

test("A7 sales page: closing the drawer over words that could not be saved asks first", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = await ministry(page);
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "download", title: "Family prayer guide", slug: `guide-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", fileIds: [] } })).json() as { id: string };
  await page.route("**/landing", (route) => route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: "synthetic" } }) : route.fallback());
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const screen = page.locator("[data-builder-screen]"), drawer = page.locator('[data-builder-panel="sales"]'), subtitle = page.locator("#sales-subtitle");
  await expect(async () => { await screen.locator('[data-builder-section="sales"]').click({ timeout: 2_000 }); await expect(subtitle).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  await subtitle.fill("Words I would hate to lose");
  await expect(drawer.getByText("synthetic", { exact: true })).toBeVisible();
  await drawer.locator("[data-sheet-dismiss]").first().click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: /Keep/ }).click();
  await expect(subtitle).toHaveValue("Words I would hate to lose");
});

test("A8 Bible verse note: a save that fails keeps the box and the words", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/bible?v=KJV&ref=JHN.1");
  const verse = page.locator('[data-reader-text] [data-verse="2"]').first(), actions = page.locator("[data-verse-actions]");
  await expect(verse).toBeVisible();
  await page.keyboard.press("Shift");
  await expect(async () => { await verse.click({ timeout: 2_000 }); await expect(actions.getByRole("button", { name: "Write a note" })).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  await actions.getByRole("button", { name: "Write a note" }).click();
  const box = actions.getByRole("textbox", { name: "Note on John 1:2" });
  await box.fill("He was there from the start.");
  await page.route("**/api/account/bible/**", (route) => route.request().method() === "GET" ? route.fallback() : route.fulfill({ status: 500, json: { error: "synthetic" } }));
  await actions.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
  await expect(box).toHaveValue("He was there from the start.");
});

test("A9 note on a person: another tab and back keeps it, and a link away asks", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = await ministry(page);
  const person = (await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Synthetic Person" } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/crm/people/${person}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const note = page.getByRole("textbox", { name: "New note" });
  await note.fill("Met after the service.");
  await page.getByRole("tab", { name: "Consent history" }).click();
  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(note).toHaveValue("Met after the service.");
  await page.getByRole("link", { name: "Home" }).filter({ visible: true }).first().click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Leave without saving?");
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(note).toHaveValue("Met after the service.");
});

test("A10 lesson note: another lesson tab and back keeps what was typed", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page), slug = `words-${randomUUID().slice(0, 8)}`;
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Talk with God." }] }] };
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", slug, title: "Walking with God", visibility: "unlisted", lessons: [{ title: "Prayer", body, outline: ["Ask"], published: true }] } })).json() as { id: string; version: number };
  expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${made.id}/state`, { headers, data: { version: made.version, state: "published" } })).status()).toBe(200);
  expect((await page.request.post(`/api/catalog/${slug}/enrolment`, { headers })).status()).toBe(200);
  await page.goto(`/courses/${slug}/learn`);
  const view = (name: string) => page.locator("[data-lesson-view]").locator("xpath=..").getByRole("link", { name, exact: true }).filter({ visible: true }).first();
  await expect(page.locator("[data-lesson-view]")).toBeVisible();
  const box = page.getByRole("textbox", { name: /note/i });
  await expect(async () => { await view("Notes").click({ timeout: 2_000 }); await expect(box).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  await box.fill("Ask before the day starts.");
  await view("Overview").click();
  await expect(box).toHaveCount(0);
  await view("Notes").click();
  await expect(box).toHaveValue("Ask before the day starts.");
});
