import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The Courses and products block and the community card, as in the drawings of 24 Dec 2026: latest three or chosen, "See all", the public list.
// Phone and computer, light and dark. Synthetic data only; nothing is paid or sent.
// SHOT_SCALE=2 takes the pictures at device scale 2.
const scale = Number(process.env.SHOT_SCALE ?? 1);
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: scale });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/courses-community-blocks";

async function look(page: Page, name: string, widths: [number, number][] = [[390, 844]]) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("a ministry puts its courses and community on its page and a visitor sees them", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const send = async <T = { id: string; version: number }>(method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers, data, timeout: 120_000 });
    expect(response.status(), `${method} ${path} ${await response.text()}`).toBeLessThan(300);
    return await response.json() as T;
  };
  const tenant = (await send<{ tenantId: string }>("post", "/api/workspaces", { name: "Harbour Light Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, stamp = Date.now().toString(36), handle = `learn-${stamp}`;
  const lesson = { title: "Welcome", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Start here." }] }] } };
  const ids: string[] = [];
  for (const title of ["Foundations of faith", "Learning to pray", "Reading the gospels", "Serving together"]) {
    const created = await send("post", `${api}/catalog`, { kind: "course", slug: `${title.toLowerCase().replace(/\W+/g, "-")}-${stamp}`, title, summary: "A short course", visibility: "listed", lessons: [lesson] });
    await send("put", `${api}/catalog/${created.id}/state`, { version: created.version, state: "published" });
    ids.push(created.id);
  }
  // A priced course (its card says no price) and a free product with one file.
  const paid = await send("post", `${api}/catalog`, { kind: "course", slug: `leading-prayer-${stamp}`, title: "Leading prayer", summary: "For prayer leaders", visibility: "listed", lessons: [lesson] });
  await send("put", `${api}/catalog/${paid.id}/state`, { version: paid.version, state: "published" });
  await send("put", `${api}/catalog/${paid.id}/landing`, { version: 0, subtitle: "", body: null, included: [], aboutHeading: "", aboutBody: "", aboutPhotoId: null, faq: [], ctaQuote: "", ctaLabel: "",
    price: { cents: 4900, currency: "EUR" }, sale: null });
  const bytes = Buffer.from("Prayer guide\n".repeat(50));
  const upload = await (await page.request.post(`${api}/files`, { headers, data: { name: "prayer-guide.txt", mime: "text/plain", size: bytes.length,
    checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(upload.upload.url, { headers: upload.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await page.request.post(`${api}/files/${upload.file.id}/confirm`, { headers })).status()).toBe(200);
  const guide = await send("post", `${api}/catalog`, { kind: "download", slug: `prayer-guide-${stamp}`, title: "Prayer guide", visibility: "listed", fileIds: [upload.file.id] });
  await send("put", `${api}/catalog/${guide.id}/state`, { version: guide.version, state: "published" });
  const community = await send("post", `${api}/communities`, { name: "Hope family", slug: `hope-${stamp}` });
  const settings = await send("patch", `${api}/communities/${community.id}`, { version: community.version, visibility: "listed", allowOpen: true, tagline: "Prayer, questions and small groups" });
  await send("post", `${api}/communities/${community.id}/publish`, { version: settings.version, published: true });

  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  await send("put", `${api}/link-in-bio`, { version: owned.version, handle, definition: { ...owned.draft, name: "Harbour Light Church", cover: false, blocks: [
    { type: "catalog", id: "block001", hidden: false, tab: "home", title: "Courses", itemIds: [], mode: "latest", seeAll: true },
    { type: "community", id: "block002", hidden: false, tab: "home", communityId: community.id }] } });
  const publish = async () => {
    const now = await (await page.request.get(`${api}/link-in-bio`)).json();
    await send("post", `${api}/link-in-bio/publication`, { action: "publish", version: now.version });
  };
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600); c.fillStyle = "#ffffff"; c.font = "600 240px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HL", 300, 316);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });

  const fields = page.locator("[data-article-block-fields]");
  const openBlock = () => page.getByRole("button", { name: /^Courses and products Courses/ }).first().click();
  await openBlock();
  await expect(fields.locator("[data-article-latest]")).toHaveCount(3);
  await look(page, "editor-latest");
  await publish();

  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const pub = await visitor.newPage(), block = pub.locator("[data-bio-catalog]"), card = pub.locator("[data-bio-community]");
  await pub.goto(`/@${handle}`);
  await expect(block.getByRole("listitem")).toHaveCount(3);
  await expect(block.getByRole("listitem").first()).toContainText("1 file · Free");
  await expect(block.getByRole("listitem").nth(1)).toContainText("1 lesson");
  await expect(block.getByRole("listitem").nth(1)).not.toContainText("Free");
  // Three cards: the first is as wide as the two below it.
  const [wide, narrow] = await Promise.all([0, 1].map(async (at) => (await block.getByRole("listitem").nth(at).boundingBox())!.width));
  expect(wide).toBeGreaterThan(narrow * 1.8);
  await expect(card).toContainText("Prayer, questions and small groups");
  await expect(card.getByText("Join", { exact: true })).toBeVisible();
  await look(pub, "page", [[390, 844], [1440, 900]]);
  await block.locator("[data-bio-see-all]").click();
  await expect(pub).toHaveURL(new RegExp(`/@${handle}/courses$`), { timeout: 120_000 });
  await expect(pub.locator("[data-bio-catalog] li")).toHaveCount(6);
  await look(pub, "all", [[390, 844], [1440, 900]]);

  // Chosen, in the owner's order.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await openBlock();
  await fields.locator('[data-article-mode="chosen"]').click();
  await fields.locator("[data-article-pick]").click();
  const sheet = page.locator("[data-article-choose]");
  await sheet.getByRole("searchbox").fill("faith");
  await expect(sheet.locator("[data-article-option]")).toHaveCount(1);
  await sheet.locator(`[data-article-option="${ids[0]}"]`).click();
  await look(page, "editor-pick");
  await sheet.getByRole("button", { name: "Add 1 item" }).click();
  await expect(fields.locator("[data-article-chosen]")).toHaveCount(1);
  await look(page, "editor-choose");
  await expect.poll(async () => (await (await page.request.get(`${api}/link-in-bio`)).json()).draft.blocks[0].itemIds.length, { timeout: 60_000 }).toBe(1);
  await publish();
  await pub.goto(`/@${handle}`);
  await expect(block.getByRole("listitem")).toHaveCount(1);
  await expect(block).toContainText("Foundations of faith");
  await card.getByRole("link", { name: "Hope family" }).click();
  await expect(pub).toHaveURL(new RegExp(`/communities/hope-${stamp}$`), { timeout: 120_000 });
  await visitor.close();
});
