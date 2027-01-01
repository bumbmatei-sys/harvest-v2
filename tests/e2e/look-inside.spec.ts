import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// "Look inside" (product page drawing, 24 Dec 2026): the owner turns it on, this browser draws the first three pages of the PDF, and a visitor
// sees those pictures and nothing else of the file. Phone and computer, light and dark. Synthetic data only; nothing is paid or sent.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/look-inside";

/** A PDF with one line of text on each of its pages. */
function pdf(pages: number) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (let i = 0; i < pages; i++) {
    const text = `BT /F1 28 Tf 40 520 Td (Day ${i + 1}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  let out = "%PDF-1.4\n";
  const at = objects.map((object, index) => { const offset = out.length; out += `${index + 1} 0 obj\n${object}\nendobj\n`; return offset; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

async function look(page: Page, name: string) {
  for (const [width, height] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    await settleForAxe(page);
    const section = page.locator("[data-look-inside]:visible");
    await section.scrollIntoViewIfNeeded();
    const found = (await new AxeBuilder({ page }).include("[data-look-inside]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
    expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}`)).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
  }
}

test("an owner lets visitors look inside a product, and takes it back", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const send = async <T = { id: string; version: number }>(method: "post" | "put", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers, data, timeout: 120_000 });
    expect(response.status(), `${method} ${path} ${await response.text()}`).toBeLessThan(300);
    return await response.json() as T;
  };
  const tenant = (await send<{ tenantId: string }>("post", "/api/workspaces", { name: "Harbour Light Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, slug = `family-guide-${Date.now().toString(36)}`, bytes = pdf(9);
  const upload = await (await page.request.post(`${api}/files`, { headers, data: { name: "family-guide.pdf", mime: "application/pdf", size: bytes.length,
    checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(upload.upload.url, { headers: upload.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await page.request.post(`${api}/files/${upload.file.id}/confirm`, { headers })).status()).toBe(200);
  const product = await send("post", `${api}/catalog`, { kind: "download", slug, title: "Family prayer guide", summary: "One page for every evening.", visibility: "listed", fileIds: [upload.file.id] });
  await send("put", `${api}/catalog/${product.id}/state`, { version: product.version, state: "published" });

  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
  const pub = await visitor.newPage();
  await pub.goto(`/products/${slug}`);
  await expect(pub.getByRole("heading", { name: "Family prayer guide" }).first()).toBeVisible();
  await expect(pub.locator("[data-look-inside]")).toHaveCount(0);

  await page.goto(`/workspaces/${tenant}/products/${product.id}`);
  await page.getByRole("button", { name: /Sales page/ }).first().click();
  const toggle = page.locator("[data-look-inside-switch]").getByRole("switch");
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  // The owner sees the pages first; nothing is stored or shown until they say so.
  const preview = page.locator("[data-look-inside-preview]");
  await expect(preview.locator("img")).toHaveCount(3, { timeout: 90_000 });
  await preview.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/owner-preview-1440.png` });
  await preview.getByRole("button", { name: "Show these 3 pages" }).click();
  await expect(preview).toHaveCount(0, { timeout: 90_000 });
  await expect(toggle).toBeChecked();
  // The product is published, so its page is public: a yes waits for "Publish changes", and until then a visitor sees no pictures.
  const publish = page.getByRole("button", { name: "Publish changes" });
  await expect(publish).toBeEnabled();
  expect((await (await page.request.get(`${api}/catalog/${product.id}/landing`)).json()).landing.sampleFileIds).toEqual([]);
  await pub.reload();
  await expect(pub.getByRole("heading", { name: "Family prayer guide" }).first()).toBeVisible();
  await expect(pub.locator("[data-look-inside]")).toHaveCount(0);
  expect((await pub.request.get(`/api/catalog/${slug}/sample/1`)).status()).toBe(404);
  await publish.click();
  await expect.poll(async () => (await (await page.request.get(`${api}/catalog/${product.id}/landing`)).json()).landing.sampleFileIds.length, { timeout: 60_000 }).toBe(3);

  await pub.reload();
  const pages = pub.locator("[data-look-inside]:visible img");
  await expect(pages).toHaveCount(3);
  await expect.poll(() => pages.first().evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  expect((await pub.request.get(`/api/catalog/${slug}/sample/4`)).status()).toBe(404);
  await look(pub, "page");
  // A page picture that is refused or gone gives way to the calm landscape, not a broken-picture icon.
  await pub.route("**/sample/*", (route) => route.fulfill({ status: 429 }));
  await pub.reload();
  await expect(pub.locator("[data-look-inside]:visible [data-calm-cover]")).toHaveCount(3);
  await expect(pub.locator("[data-look-inside]:visible img")).toHaveCount(0);
  await pub.unroute("**/sample/*");

  // A no waits the same way: the pictures stay public until it is published.
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await pub.reload();
  await expect(pub.locator("[data-look-inside]:visible img")).toHaveCount(3);
  await publish.click();
  await expect.poll(async () => (await (await page.request.get(`${api}/catalog/${product.id}/landing`)).json()).landing.sampleFileIds.length, { timeout: 60_000 }).toBe(0);
  await pub.reload();
  await expect(pub.locator("[data-look-inside]")).toHaveCount(0);
  expect((await pub.request.get(`/api/catalog/${slug}/sample/1`)).status()).toBe(404);
  await visitor.close();
});
