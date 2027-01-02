import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { defaultBrand } from "../../src/lib/email/blocks";

// A verse and a day's reading are chosen from the Bible: translation, book, chapter, verses. Nothing is cut short. The King James text is the imported one.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/newsletter-bible-picker";

for (const width of [360, 390, 430]) test(`a verse and a reading from the Bible, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = { version: 2, brand: { ...defaultBrand, address: "12 Main Street" }, blocks: [
    { id: "verse001", type: "verse", text: "Old words", reference: "Old reference", imageUrl: "", alt: "", art: "verse" },
    { id: "read0001", type: "readings", heading: "This week", items: [{ day: "Mon", passage: "Typed by hand" }], buttonLabel: "Read", url: "" },
  ] };
  const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()).content.blocks as { type: string; text?: string; reference?: string; items?: { passage: string }[] }[];
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const drawer = page.locator('[data-editor-drawer="part"]'), picker = drawer.locator("[data-passage-picker]");
  const edit = async (type: string) => { await page.locator(`[data-email-canvas] li[data-block-type="${type}"]`).click({ position: { x: 4, y: 4 } }); await page.locator("[data-edit-part]").click(); await expect(drawer).toBeVisible(); };
  const picture = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  };
  const choose = async (book: string, chapter: string) => { await picker.locator(`[data-book="${book}"]`).click(); await picker.getByRole("button", { name: chapter, exact: true }).click(); };

  await edit("verse");
  await drawer.locator("[data-from-bible]").click();
  await expect(picker.locator('[data-book="JHN"]')).toBeVisible();
  await picture("verse-books");
  await choose("JHN", "John 3");
  const use = picker.getByRole("button", { name: "Use this passage" });
  await expect(use).toBeDisabled();
  // One button on this step: "Done" would close over the verses and lose them.
  await expect(drawer.locator("[data-part-done]")).toBeHidden();
  // The phone's Back takes one step at a time: verses, books, block. The drawer stays open.
  await page.goBack();
  await expect(picker.locator('[data-book="JHN"]')).toBeVisible();
  await picker.locator('[data-book="JHN"]').click();
  await page.goBack();
  await expect(picker.locator('[data-book="JHN"]')).toBeVisible();
  await page.goBack();
  await expect(picker).toHaveCount(0);
  await expect(drawer.locator("[data-from-bible]")).toBeVisible();
  await drawer.locator("[data-from-bible]").click();
  await choose("JHN", "John 3");
  // A whole run of verses is longer than the block holds: said, and nothing changed.
  await picker.getByLabel("From verse").fill("16");
  await picker.getByLabel("To verse").fill("21");
  await use.click();
  await expect(picker.getByRole("alert")).toContainText("600 characters");
  await picture("verse-too-long");
  // Two verses, as people often choose, are taken.
  await picker.getByLabel("To verse").fill("17");
  await use.click();
  await expect(picker).toHaveCount(0);
  await expect.poll(async () => (await stored())[0]!.reference).toBe("John 3:16–17 (KJV)");
  await drawer.locator("[data-from-bible]").click();
  await choose("JHN", "John 3");
  await picker.getByLabel("From verse").fill("16");
  await use.click();
  await expect(picker).toHaveCount(0);
  await expect.poll(async () => (await stored())[0]!.reference).toBe("John 3:16 (KJV)");
  expect((await stored())[0]!.text).toMatch(/^For God so loved the world.*everlasting life\.$/);
  await picture("verse-filled");
  await expect(drawer.locator("[data-part-done]")).toBeVisible();
  await drawer.getByRole("button", { name: "Back", exact: true }).click();

  // An answer that comes after the writer has gone Back is dropped: what they typed since then stays.
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/bible/verses?**", async (route) => { await held; await route.continue(); });
  await edit("verse");
  await drawer.locator("[data-from-bible]").click();
  await choose("JHN", "John 3");
  await picker.getByLabel("From verse").fill("17");
  const answered = page.waitForResponse("**/api/bible/verses?**");
  await use.click();
  await page.goBack();
  await expect(picker.locator('[data-book="JHN"]')).toBeVisible();
  await page.goBack();
  await expect(picker).toHaveCount(0);
  await drawer.getByLabel("Text", { exact: true }).fill("My own typed words");
  release();
  await answered;
  await page.waitForTimeout(1500);
  await expect(drawer.getByLabel("Text", { exact: true })).toHaveValue("My own typed words");
  await expect.poll(async () => (await stored())[0]!.text).toBe("My own typed words");
  await page.unroute("**/api/bible/verses?**");
  await drawer.getByRole("button", { name: "Back", exact: true }).click();

  await edit("readings");
  await drawer.getByRole("button", { name: "Edit row 1" }).click();
  await drawer.locator("[data-from-bible]").click();
  // A verse the chapter does not have is refused for a reading too.
  await choose("PSA", "Psalm 23");
  await picker.getByLabel("From verse").fill("90");
  await use.click();
  await expect(picker.getByRole("alert")).toContainText("no such verse");
  expect((await stored())[1]!.items![0]!.passage).toBe("Typed by hand");
  await page.goBack();
  await choose("PSA", "Psalm 23");
  await picture("reading-verses");
  await use.click();
  await expect.poll(async () => (await stored())[1]!.items![0]!.passage).toBe("Psalm 23");
});
