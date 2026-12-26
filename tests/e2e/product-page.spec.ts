import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The product page of a free product (founder drawing, 24 Dec 2026): the cover as a book, "Ebook by", facts that exist, one button that gets it and
// opens it in Harvest, and after that the files, read and kept offline; never a download. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.PRODUCT_SHOTS ?? "test-results/product-page-shots";

/** A 24-page PDF: a coloured cover, then one numbered line on each page. */
function pdf() {
  const pages = 24, contents = (index: number) => index === 0
    ? "0.11 0.31 0.45 rg 0 0 300 420 re f 0.93 0.76 0.5 rg 0 0 300 120 re f 1 1 1 rg BT /F1 30 Tf 30 320 Td (Psalms) Tj ET"
    : `BT /F1 22 Tf 30 360 Td (Page ${index + 1}) Tj ET`;
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${Array.from({ length: pages }, (_, index) => `${4 + index * 2} 0 R`).join(" ")}]/Count ${pages}>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...Array.from({ length: pages }, (_, index) => [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 420]/Contents ${5 + index * 2} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`,
      `<</Length ${contents(index).length}>>stream\n${contents(index)}\nendstream`]).flat()];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => { const at = body.length; body += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${body}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
}

async function send(page: Page, method: "post" | "put" | "patch", path: string, data?: unknown) {
  const response = await page.request[method](path, { headers: { origin }, data });
  expect(response.status(), `${method} ${path}`).toBeLessThan(300);
  return response.json();
}

async function person(browser: Browser, width: number, mode: "light" | "dark") {
  const context = await browser.newContext({ viewport: { width, height: width < 1024 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: mode, reducedMotion: "reduce" });
  return context.newPage();
}

async function check(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`).toBe(true);
  await page.screenshot({ path: `${shots}/${name}.png` });
}

for (const [width, mode] of [[390, "light"], [390, "dark"], [1440, "light"], [1440, "dark"]] as const) {
  test(`a free product: the page, getting it, reading and keeping it (${width} ${mode})`, async ({ page: owner, browser }) => {
    test.setTimeout(420_000);
    await mkdir(shots, { recursive: true });
    await signIn(owner);
    const tenant = (await send(owner, "post", "/api/workspaces", { name: "Grace Church", audience: "church" })).tenantId as string;
    const api = `/api/workspaces/${tenant}`, slug = `guide-${randomUUID().slice(0, 8)}`, ids: string[] = [];
    for (const name of ["family-prayer-guide", "cards-to-print", "evening-prayers"]) {
      const data = pdf();
      const created = await send(owner, "post", `${api}/files`, { name: `${name}.pdf`, mime: "application/pdf", size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" });
      expect((await owner.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
      await send(owner, "post", `${api}/files/${created.file.id}/confirm`);
      ids.push(created.file.id);
    }
    const item = await send(owner, "post", `${api}/catalog`, { kind: "download", slug, title: "Family prayer guide", visibility: "public", fileIds: ids,
      summary: "One page for every evening: a short reading, one question and a prayer your children can say with you. Print the cards, or read along on a phone.",
      // A name given in the editor is shown as written; the file keeps its own.
      fileTitles: { [ids[2]]: "Evening prayers, self-led" } });
    await send(owner, "put", `${api}/catalog/${item.id}/state`, { version: item.version, state: "published" });

    const page = await person(browser, width, mode), context = page.context();
    const phone = width < 1024, root = page.locator("[data-product-page]");
    const button = (name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
    // A visitor: the book, who it is from, the facts that exist, and signing in. No file and no download.
    await page.goto(`/products/${slug}`);
    await expect(root.getByRole("heading", { name: "Family prayer guide", level: 1 })).toBeVisible();
    if (phone) {
      await expect(page.locator("[data-product-by]")).toHaveText("Ebook by Grace Church");
      await expect(page.locator("[data-product-facts] li")).toContainText(["3", "kB"]);
    }
    await expect(page.getByRole("link", { name: "Sign in to get it for free" }).filter({ visible: true })).toBeVisible();
    await expect(root.getByText(/download/i)).toHaveCount(0);
    // Nobody has reviewed yet: a visitor sees no Reviews part.
    await expect(root.getByRole("heading", { name: "Reviews" })).toHaveCount(0);
    await check(page, `visitor-${width}-${mode}`);

    // Signed in: one tap gets it and opens it in Harvest's reader.
    await signIn(page);
    await page.goto(`/products/${slug}`);
    await check(page, `get-${width}-${mode}`);
    await button("Get it for free").click();
    const reader = page.getByRole("dialog");
    await expect(reader.locator("canvas[data-pdf-page]")).toHaveCount(24);
    await reader.getByRole("button", { name: "Back", exact: true }).click();
    await expect(reader).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
    // After getting it: in the Library, read now, and kept offline from its row.
    await expect(phone ? page.getByRole("status").filter({ hasText: "It is in your Library" }) : page.locator("[data-product-card]").getByText("It is in your Library")).toBeVisible();
    await expect(page.locator("[data-file-line]").first()).not.toContainText("saved offline");
    if (phone) { await page.locator("[data-product-more]").click(); await page.getByRole("dialog").getByRole("button", { name: "Save offline" }).click(); }
    else await page.locator("[data-product-save]").click();
    await expect(page.locator("[data-file-line]").filter({ hasText: "saved offline" })).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Open Cards to print" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open Evening prayers, self-led" })).toBeVisible();
    // No public page for this ministry yet: it is named, and nothing to press.
    await expect(page.locator("[data-product-ministry]").filter({ visible: true })).toContainText("Grace Church");
    await expect(page.locator("a[data-product-ministry], [data-product-ministry] a")).toHaveCount(0);
    await expect(page.locator("[data-review-row]")).toBeVisible();
    await expect(root.getByText(/download/i)).toHaveCount(0);
    await check(page, `owned-${width}-${mode}`);
    // The review opens in the shared drawer on a phone and a centred dialog on a computer.
    await page.locator("[data-review-row]").click();
    await expect(page.locator('[data-slot="phone-sheet"]').getByRole("heading", { name: "Write a review" })).toBeVisible();
    await check(page, `review-${width}-${mode}`);
    await page.locator("[data-sheet-dismiss]").click();
    await expect(page.locator('[data-slot="phone-sheet"]')).toHaveCount(0);
    // On a computer the top card and the file cards share their edges.
    if (!phone) {
      const edges = async (selector: string) => { const box = (await page.locator(selector).filter({ visible: true }).first().boundingBox())!; return [Math.round(box.x), Math.round(box.x + box.width)]; };
      expect(await edges("[data-product-inside]")).toEqual(await edges("[data-product-card]"));
    }
    await button("Read now").click();
    await expect(reader.locator("canvas[data-pdf-page]")).toHaveCount(24);
    await context.close();
  });
}

for (const mode of ["light", "dark"] as const) {
  test(`the computer page at every width, with others from the same ministry, a long title and nothing else (${mode})`, async ({ page: owner, browser }) => {
    test.setTimeout(600_000);
    await mkdir(shots, { recursive: true });
    await signIn(owner);
    const tenant = (await send(owner, "post", "/api/workspaces", { name: "Grace Church", audience: "church" })).tenantId as string;
    const api = `/api/workspaces/${tenant}`;
    const make = async (title: string, names: string[]) => {
      const slug = `guide-${randomUUID().slice(0, 8)}`, ids: string[] = [];
      for (const name of names) {
        const data = pdf();
        const created = await send(owner, "post", `${api}/files`, { name: `${name}.pdf`, mime: "application/pdf", size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" });
        expect((await owner.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
        await send(owner, "post", `${api}/files/${created.file.id}/confirm`);
        ids.push(created.file.id);
      }
      const item = await send(owner, "post", `${api}/catalog`, { kind: "download", slug, title, visibility: "public", fileIds: ids, summary: "One page for every evening: a short reading, one question and a prayer your children can say with you." });
      await send(owner, "put", `${api}/catalog/${item.id}/state`, { version: item.version, state: "published" });
      made.set(slug, item.id);
      return slug;
    };
    // "More from" lists what Discover shows: the owner's opt-in and the platform's yes.
    const made = new Map<string, string>(), admin = await discoverAdmin();
    const list = async (slug: string) => {
      const id = made.get(slug)!, listings = await (await owner.request.get(`${api}/discover/listings`)).json() as { items: { id: string; version: number }[] };
      await send(owner, "patch", `${api}/discover/listings/product/${id}`, { version: listings.items.find((entry) => entry.id === id)?.version ?? 0, optIn: true, category: "discipleship", language: "en" });
      await admin.decide("product", id, "approve");
    };
    const long = "A very long title for a family prayer guide that goes on over two full lines and more";
    const alone = await make("Family prayer guide", ["family-prayer-guide", "cards-to-print", "evening-prayers"]);
    const visitor = await person(browser, 1280, mode), reader = await person(browser, 1280, mode);
    await signIn(reader);
    const widths = [1024, 1280, 1440, 1920] as const;
    const look = async (page: Page, slug: string, name: string) => {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(`/products/${slug}`);
        const card = page.locator("[data-product-card]");
        await expect(card).toBeVisible();
        const box = (await card.boundingBox())!;
        expect(box.width, `${name} ${width}`).toBeLessThanOrEqual(1240);
        // The buttons of the top card stand on one line.
        const tops = await card.getByRole("button").or(card.getByRole("link", { name: /Sign in to get it/ })).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2));
        expect(Math.max(...tops) - Math.min(...tops), `${name} ${width} buttons`).toBeLessThanOrEqual(2);
        await check(page, `computer-${name}-${width}-${mode}`);
      }
    };
    // Nothing else from this ministry and no public page: the top card, the files and the ministry's card without a button.
    await look(visitor, alone, "alone-signed-out");
    await expect(visitor.locator("[data-product-inside] [data-file-card]")).toHaveCount(3);
    await expect(visitor.locator("[data-product-inside]")).toContainText(["Cards to print"]);
    await expect(visitor.locator("[data-product-inside] button")).toHaveCount(0);
    await expect(visitor.locator("[data-product-more-from] [data-product-ministry]")).toContainText("Grace Church");
    await expect(visitor.locator("[data-product-more-from] a")).toHaveCount(0);
    for (const title of ["Walking with John", "Prayers for new parents", "Serving your street", "A quiet morning", "A fifth one"]) await list(await make(title, ["notes"]));
    const longSlug = await make(long, ["notes"]);
    await look(visitor, longSlug, "long-signed-out");
    // Four others, and the ministry's card with the way to its page, which now has something to show.
    await expect(visitor.locator("[data-product-more-from] [data-product-ministry] a")).toHaveAttribute("href", `/creators/${tenant}`);
    await expect(visitor.locator("[data-product-more-from] a")).toHaveCount(5);
    await expect(visitor.locator("[data-product-card] a").filter({ hasText: "Grace Church" })).toHaveAttribute("href", `/creators/${tenant}`);
    await expect(visitor.locator("[data-product-more-from]").getByText("Free, 24 pages")).toHaveCount(4);
    await look(reader, alone, "before");
    await reader.getByRole("button", { name: "Get it for free", exact: true }).filter({ visible: true }).click();
    await expect(reader.getByRole("dialog").locator("canvas[data-pdf-page]")).toHaveCount(24);
    await look(reader, alone, "after");
    await expect(reader.locator("[data-product-card]").getByText("It is in your Library")).toBeVisible();
    await reader.getByRole("button", { name: "Save offline", exact: true }).click();
    await reader.getByRole("button", { name: "Saved offline", exact: true }).click();
    await expect(reader.getByRole("menuitem", { name: "Remove from device" })).toBeVisible();
    await reader.keyboard.press("Escape");
    await visitor.context().close();
    await reader.context().close();
  });
}
