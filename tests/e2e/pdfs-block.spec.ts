import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The PDFs block (drawing b2): public PDFs only, latest three or chosen, "See all", and Harvest's reader for a signed-out visitor. Phone and
// computer, light and dark. Synthetic data only; nothing is paid or sent.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/pdfs-block";

/** A PDF of `pages` pages, each with the title. */
function pdf(title: string, pages = 1) {
  const text = `BT /F1 24 Tf 40 520 Td (${title}) Tj ET`, stream = `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${5 + i} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", stream,
    ...Array.from({ length: pages }, () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>")];
  let out = "%PDF-1.4\n";
  const at = objects.map((object, index) => { const offset = out.length; out += `${index + 1} 0 obj\n${object}\nendobj\n`; return offset; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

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

test("a ministry puts its public PDFs on its page and a visitor reads one", async ({ page, browser }) => {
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
  const api = `/api/workspaces/${tenant}`, handle = `read-${Date.now().toString(36)}`;
  const ids: Record<string, string> = {};
  for (const [name, visibility] of [["Family prayer guide", "public"], ["Recipes for forty", "public"], ["Welcome booklet", "public"], ["Advent readings", "public"], ["Board minutes", "private"]]) {
    const bytes = pdf(name, name === "Advent readings" ? 24 : 1);
    const upload = await (await page.request.post(`${api}/files`, { headers, data: { name: `${name}.pdf`, mime: "application/pdf", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility } })).json();
    expect((await page.request.put(upload.upload.url, { headers: upload.upload.headers, data: bytes })).ok()).toBe(true);
    expect((await page.request.post(`${api}/files/${upload.file.id}/confirm`, { headers })).status()).toBe(200);
    ids[name] = upload.file.id;
  }
  // The test server has no scanner, so a public upload waits; mark them checked as the scanner would.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("update files set status = 'ready' where tenant_id = $1", [tenant]); } finally { await admin.end(); }

  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  await send("put", `${api}/link-in-bio`, { version: owned.version, handle, definition: { ...owned.draft, name: "Harbour Light Church", cover: false, blocks: [
    { type: "pdfs", id: "block001", hidden: false, tab: "home", title: "PDFs and ebooks", mode: "latest", added: ["Family prayer guide", "Recipes for forty", "Welcome booklet", "Advent readings", "Board minutes"].map((name) => ids[name]), fileIds: [], seeAll: true }] } });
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
  const openBlock = () => page.getByRole("button", { name: /Public PDFs/ }).filter({ hasNotText: "Actions" }).nth(1).click();
  await openBlock();
  await expect(fields.locator("[data-article-latest]")).toHaveCount(3);
  await expect(fields).not.toContainText("Board minutes");
  // Newest first, here and on the page.
  const latest = ["Advent readings", "Welcome booklet", "Recipes for forty"];
  for (const [at, name] of latest.entries()) await expect(fields.locator("[data-article-latest]").nth(at)).toContainText(name);
  await expect(page.locator("[data-pdf-added]")).toHaveCount(4);
  await page.locator("[data-pdf-add]").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await look(page, "editor-added");
  // Mid-scroll, the drawer's fixed Done button lies over the next field; look at it scrolled clear of the footer.
  await page.locator("#tab-block001").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await look(page, "editor-latest");
  await publish();

  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
  const pub = await visitor.newPage(), block = pub.locator("[data-bio-pdfs]");
  await pub.goto(`/@${handle}`);
  await expect(block.getByRole("listitem")).toHaveCount(3);
  for (const [at, name] of latest.entries()) await expect(block.getByRole("listitem").nth(at)).toContainText(name);
  await expect(block).not.toContainText("Board minutes");
  await expect(block).toContainText("PDF · 24 pages");
  await look(pub, "page", [[390, 844], [1440, 900]]);
  await block.locator(`[data-bio-pdf="${ids["Advent readings"]}"]`).click();
  const reader = pub.locator("[data-file-viewer]");
  await expect(reader.locator("[data-pdf-viewer=ready]")).toBeVisible({ timeout: 90_000 });
  await expect(reader).toContainText("24");
  await expect(reader.getByRole("button", { name: /offline|download/i })).toHaveCount(0);
  await look(pub, "reader", [[390, 844], [1440, 900]]);
  // The bare address never gives the file: it shows the list on the page; a grant cannot be asked for by a visit.
  const bare = await pub.request.get(`/@${handle}/pdf/${ids["Advent readings"]}`, { maxRedirects: 0 });
  expect([bare.status(), bare.headers().location]).toEqual([302, `/@${handle}/pdfs`]);
  expect((await pub.request.get(`/@${handle}/pdf/${ids["Advent readings"]}/grant`)).status()).toBe(404);
  await pub.goto(`/@${handle}/pdfs`);
  await expect(pub.locator("[data-bio-pdf]")).toHaveCount(4);
  await look(pub, "all", [[390, 844], [1440, 900]]);
  await visitor.close();
});
