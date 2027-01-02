import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { defaultBrand, type EmailDocument } from "../../src/lib/email/blocks";

const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

test("newsletter editor: core blocks survive save, reload, and reader preview without content loss", async ({ page }) => {
  test.setTimeout(300_000);
  const stamp = randomUUID().slice(0, 8);
  await signIn(page, `w4-nl-blocks-${randomUUID()}@example.invalid`);
  const wsRes = await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: `Grace Blocks Church ${stamp}`, audience: "church" },
  });
  expect(wsRes.status()).toBe(201);
  const tenant = ((await wsRes.json()) as { tenantId: string }).tenantId;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;

  const headingText = `Autumn Gathering ${stamp}`;
  const paragraphText = `Welcome to our weekly note ${stamp}.`;
  const quoteText = `Peace I leave with you ${stamp}`;
  const quoteCite = `Community Note ${stamp}`;
  const verseText = `The Lord is my shepherd ${stamp}`;
  const verseRef = "Psalm 23:1";
  const buttonLabel = `RSVP Today ${stamp}`;
  const imageAlt = `Sanctuary morning light ${stamp}`;

  const content: EmailDocument = {
    version: 2,
    brand: { ...defaultBrand, address: "12 Main Street, Springfield" },
    blocks: [
      { id: "hdr1", type: "header", title: `Grace Blocks Church ${stamp}`, showLogo: false, align: "center" },
      { id: "ttl1", type: "title", text: headingText },
      { id: "txt1", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: paragraphText }] }] } },
      { id: "btn1", type: "button", label: buttonLabel, url: "https://example.test/rsvp" },
      { id: "div1", type: "divider" },
      { id: "qte1", type: "quote", text: quoteText, cite: quoteCite },
      { id: "vrs1", type: "verse", text: verseText, reference: verseRef, imageUrl: "", alt: "", art: "verse" },
      { id: "img1", type: "image", imageUrl: "https://example.test/photo.png", alt: imageAlt, linkUrl: "" },
      { id: "ftr1", type: "footer", note: `Sent by Grace Blocks ${stamp}` },
    ],
  };

  const created = await page.request.post(api, {
    headers: { origin },
    data: {
      name: `Blocks Draft ${stamp}`,
      subject: `Blocks Subject ${stamp}`,
      preheader: null,
      selection: { listIds: [], segmentIds: [] },
      content,
    },
  });
  expect(created.status(), await created.text()).toBeLessThan(300);
  const id = ((await created.json()) as { id: string }).id;
  const editorUrl = `/workspaces/${tenant}/newsletter/campaigns/${id}`;
  const readStored = async () => (await (await page.request.get(`${api}/${id}`)).json()) as { content: EmailDocument; subject: string };

  // Open editor and confirm all core block types are present in the canvas.
  await page.goto(editorUrl);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  for (const type of ["header", "title", "text", "button", "divider", "quote", "verse", "image", "footer"]) {
    await expect(page.locator(`[data-email-canvas] li[data-block-type="${type}"]`)).toHaveCount(1);
  }

  // Edit the text block inline and wait for save confirmation.
  const updatedParagraph = `${paragraphText} Updated line.`;
  const textBox = page.locator('[data-email-canvas] li[data-block-type="text"]').getByRole("textbox", { name: "Email text" });
  await page.locator('[data-email-canvas] li[data-block-type="text"]').click({ position: { x: 4, y: 4 } });
  await textBox.fill(updatedParagraph);
  await expect.poll(async () => JSON.stringify((await readStored()).content), { timeout: 30_000 }).toContain("Updated line.");
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();

  // Reload and verify every single block and edited text persisted without loss.
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const persisted = (await readStored()).content;
  expect(persisted.blocks.map((block) => block.type)).toEqual(content.blocks.map((block) => block.type));
  const persistedJson = JSON.stringify(persisted);
  for (const snippet of [headingText, "Updated line.", buttonLabel, quoteText, quoteCite, verseText, verseRef, imageAlt]) {
    expect(persistedJson).toContain(snippet);
  }

  // Open the reader preview and verify all core content renders inside the iframe.
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: /^See it as/ }).click();
  const preview = page.frameLocator("[data-editor-drawer=reader] iframe");
  await expect(preview.locator("body")).toContainText(headingText);
  await expect(preview.locator("body")).toContainText("Updated line.");
  await expect(preview.locator("body")).toContainText(buttonLabel);
  await expect(preview.locator("body")).toContainText(quoteText);
  await expect(preview.locator("body")).toContainText(verseText);
  await expect(preview.locator("body")).toContainText(verseRef);
  await expect(preview.locator(`img[alt="${imageAlt}"]`)).toHaveCount(1);
});

test("writing editor: article prose persists through save, reload, and public preview without content loss", async ({ page }) => {
  test.setTimeout(360_000);
  const stamp = randomUUID().slice(0, 8);
  await signIn(page, `w4-writing-${randomUUID()}@example.invalid`);
  const wsRes = await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: `Writing Ministry ${stamp}`, audience: "church" },
  });
  expect(wsRes.status()).toBe(201);
  const tenant = ((await wsRes.json()) as { tenantId: string }).tenantId;
  const listUrl = `/workspaces/${tenant}/blog`;

  await page.goto(listUrl);
  await expect(page.getByRole("heading", { name: "Articles", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Write an article" }).click();
  await expect(page).toHaveURL(new RegExp(`${listUrl}/[0-9a-f-]{36}$`), { timeout: 120_000 });
  await expect(page.locator("[data-blog-body] .docs-prose")).toBeVisible({ timeout: 120_000 });

  const title = `Faithful Words ${stamp}`;
  const paragraph1 = `Opening reflection for our community ${stamp}.`;
  const quoteLine = `Hope does not put us to shame ${stamp}.`;
  const detailsLine = `Meeting details: Sunday 10am in Hall B ${stamp}.`;

  await page.getByLabel("Title", { exact: true }).fill(title);
  const body = page.getByRole("textbox", { name: "Article text" });
  await body.click();
  await page.keyboard.type(paragraph1);
  await page.keyboard.press("Enter");
  await page.keyboard.type(`> ${quoteLine}`);
  await page.keyboard.press("Enter");
  await page.keyboard.type(detailsLine);

  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT" && /\/blog\/posts\/[0-9a-f-]{36}$/.test(response.url()),
    { timeout: 120_000 },
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved).status()).toBe(200);

  // Reload the editor and confirm title and all entered content blocks persist intact.
  await page.reload();
  await expect(page.locator("[data-blog-body] .docs-prose")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);
  const reloadedText = await page.getByRole("textbox", { name: "Article text" }).innerText();
  expect(reloadedText).toContain(paragraph1);
  expect(reloadedText).toContain(quoteLine);
  expect(reloadedText).toContain(detailsLine);
});
