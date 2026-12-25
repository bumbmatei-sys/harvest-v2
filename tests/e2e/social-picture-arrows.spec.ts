// The row under a picture card: an arrow only where the picture can go, the pencil and remove sharing the row, and focus staying with the moved
// picture. Fake provider and synthetic pictures; storage is stood in for and nothing is sent.
import { deflateSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const evidence = process.env.PICTURE_CARD_SHOTS ?? "test-results/picture-cards";
const releaseAfter = releaseSocialConnectionsAfterEach();
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf: Buffer) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(4); head.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(body)); return Buffer.concat([head, body, tail]); };
function png(width: number, height: number, from: [number, number, number], to: [number, number, number]) {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) { const row = Buffer.alloc(1 + width * 3); for (let x = 0; x < width; x++) { const t = (x / width + y / height) / 2; for (let i = 0; i < 3; i++) row[1 + x * 3 + i] = Math.round(from[i] + (to[i] - from[i]) * t); } rows.push(row); }
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

async function setup(page: Page) {
  const email = await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`;
  const x = (await (await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-twitter" } })).json()).connection.id as string;
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  const file = async (name: string) => { const id = randomUUID();
    await admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata) values ($1,$2,$3,$4,$5,'image/png',1000,$6,'ready',true,$7)`,
      [id, tenant, owner, `workspaces/${tenant}/files/${id}`, name, id.replace(/-/g, "").padEnd(64, "0"), JSON.stringify({ width: 1080, height: 1080 })]);
    return id; };
  const a = await file("one.png"), b = await file("two.png"), c = await file("three.png");
  await admin.end();
  const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#20c997"/></svg>')}`;
  await page.route(`**/api/workspaces/${tenant}/files/*/download`, (route) => route.fulfill({ json: { url: picture } }));
  const draft = async () => (await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content: "One", media: [{ fileId: a }], thread: [{ text: "Two", media: [{ fileId: b }] }], connectionIds: [x], variants: {} } })).json()).draft.id as string;
  const read = async (id: string) => (await (await page.request.get(`${api}/drafts/${id}`)).json()).draft.document;
  return { tenant, api, a, b, c, draft, read };
}

/** What each card's row offers, and that its buttons fill the row in equal parts, 44px high. */
async function rows(cards: Locator) {
  return cards.evaluateAll((list) => list.map((card) => {
    const row = card.querySelector('[data-testid="media-actions"]')!, buttons = [...row.querySelectorAll("button")], width = row.getBoundingClientRect().width;
    const boxes = buttons.map((button) => button.getBoundingClientRect());
    return { offers: buttons.map((button) => button.getAttribute("aria-label")!.replace(/ (one|two|three)\.png/, "").replace(/ for$/, "")),
      even: boxes.every((box) => Math.abs(box.width - width / boxes.length) <= 1 && box.height >= 43.5) };
  }));
}
const earlier = "Move earlier", later = "Move later", pencil = "Alt text", remove = "Remove";
const expected = [[[pencil, remove]], [[later, pencil, remove], [earlier, pencil, remove]], [[later, pencil, remove], [earlier, later, pencil, remove], [earlier, pencil, remove]]];

test("picture cards offer the arrows their place allows, and an arrow moves the picture", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const { tenant, api, a, b, c } = await setup(page);
  const seeded: Record<string, string> = { "one.png": a, "two.png": b, "three.png": c };
  await page.route(`**${api}/media`, async (route) => { const name = route.request().postDataJSON().name as string; await route.fulfill({ status: 201, json: { file: { id: seeded[name], name, mime: "image/png", size: 1, status: "pending", mediaMetadata: null }, upload: { kind: "single" } } }); });
  await page.route(`**${api}/media/*/parts`, (route) => route.fulfill({ json: { upload: { url: `${origin}/__put`, method: "PUT", headers: {} } } }));
  await page.route("**/__put", (route) => route.fulfill({ status: 200, headers: { etag: '"abc"' }, body: "" }));
  await page.route(`**${api}/media/*/confirm`, async (route) => { const id = route.request().url().split("/media/")[1].split("/")[0]; const name = Object.keys(seeded).find((key) => seeded[key] === id)!;
    await route.fulfill({ json: { file: { id, name, mime: "image/png", size: 1, status: "ready", mediaMetadata: { width: 400, height: 300 } } } }); });
  const files = [["one.png", png(400, 300, [47, 111, 143], [244, 184, 96])], ["two.png", png(300, 400, [30, 120, 80], [230, 230, 120])], ["three.png", png(400, 400, [140, 60, 100], [250, 160, 120])]] as const;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const count of [1, 2, 3]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/workspaces/${tenant}/social/compose`);
      await page.getByTestId("media-input").first().setInputFiles(files.slice(0, count).map(([name, buffer]) => ({ name, mimeType: "image/png", buffer })), { timeout: 120_000 });
      for (const [width, height, testId] of [[1440, 900, "media-item"], [390, 844, "phone-media-item"]] as const) {
        await page.setViewportSize({ width, height });
        const cards = page.getByTestId(testId);
        await expect(cards).toHaveCount(count, { timeout: 120_000 });
        await expect(page.getByTestId("media-status")).toHaveCount(0);
        await expect(cards.first().locator("img")).toBeVisible();
        const offered = await rows(cards);
        expect(offered.map((card) => card.offers), `${width} ${count}`).toEqual(expected[count - 1]);
        expect(offered.every((card) => card.even), `${width} ${count}`).toBe(true);
        await page.screenshot({ path: `${evidence}/cards-${width}-${scheme}-${count}.png` });
        if (count < 3) continue;
        // To the end: its "later" arrow is gone there, so focus goes to the other one; then back to where it was.
        const names = () => cards.locator("img").evaluateAll((list) => list.map((image) => image.getAttribute("alt")));
        await page.getByRole("button", { name: "Move one.png later" }).click();
        await expect.poll(names).toEqual(["two.png", "one.png", "three.png"]);
        await expect(page.getByRole("button", { name: "Move one.png later" })).toBeFocused();
        await page.getByRole("button", { name: "Move one.png later" }).press("Enter");
        await expect.poll(names).toEqual(["two.png", "three.png", "one.png"]);
        await expect(page.getByRole("button", { name: "Move one.png earlier" })).toBeFocused();
        await page.getByRole("button", { name: "Move one.png earlier" }).press("Enter");
        await page.getByRole("button", { name: "Move one.png earlier" }).press("Enter");
        await expect.poll(names).toEqual(["one.png", "two.png", "three.png"]);
      }
    }
  }
});
