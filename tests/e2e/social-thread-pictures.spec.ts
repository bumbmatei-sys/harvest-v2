// Pictures belong to their post: moving a post, undoing it, and changing one network's own version never takes a picture from a post that still has
// it. Fake provider and synthetic data only; storage is stood in for and nothing is sent.
import { deflateSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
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
  const a = await file("first.png"), b = await file("second.png"), c = await file("third.png");
  await admin.end();
  const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#20c997"/></svg>')}`;
  await page.route(`**/api/workspaces/${tenant}/files/*/download`, (route) => route.fulfill({ json: { url: picture } }));
  const draft = async () => (await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content: "One", media: [{ fileId: a }], thread: [{ text: "Two", media: [{ fileId: b }] }], connectionIds: [x], variants: {} } })).json()).draft.id as string;
  const read = async (id: string) => (await (await page.request.get(`${api}/drafts/${id}`)).json()).draft.document;
  return { tenant, api, a, b, c, draft, read };
}
const save = async (page: Page) => { await page.getByRole("button", { name: "More actions" }).click(); await page.getByRole("menuitem", { name: "Save draft" }).click(); await expect(page.getByText("Draft saved.")).toBeVisible(); };

test("on a computer: a moved post keeps its pictures, Undo brings the order back, and a network's own removal stays its own", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { tenant, a, b, draft, read } = await setup(page);
  const moved = await draft();
  await page.goto(`/workspaces/${tenant}/social/compose?draft=${moved}`);
  const rows = page.getByTestId("composer").getByTestId("phone-thread-part");
  await expect(rows).toHaveCount(2);
  const grip = rows.nth(1).getByRole("button", { name: "Move 2 of 2", exact: true });
  await grip.focus();
  await page.keyboard.press("Space");
  await expect(grip).toHaveAttribute("aria-pressed", "true");
  // The row is picked up over itself. The keyboard sensor starts listening one timer turn after that: a timer asked for now runs after its own,
  // so an arrow sent from here on is heard (sent sooner it is lost and the row stays where it is).
  const announced = page.locator('[id^="DndLiveRegion"]').first();
  await expect(announced).toContainText("moved over droppable area");
  await page.evaluate(() => new Promise<void>((done) => { setTimeout(done, 0); }));
  await page.keyboard.press("ArrowUp");
  await expect(announced).toContainText("over droppable area first");
  await page.keyboard.press("Space");
  await expect(rows.nth(0).getByRole("textbox")).toHaveValue("Two");
  await save(page);
  expect(await read(moved)).toMatchObject({ content: "Two", media: [{ fileId: b }], thread: [{ text: "One", media: [{ fileId: a }] }] });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows.nth(0).getByRole("textbox")).toHaveValue("One");
  await save(page);
  expect(await read(moved)).toMatchObject({ content: "One", media: [{ fileId: a }], thread: [{ text: "Two", media: [{ fileId: b }] }] });

  const own = await draft();
  await page.goto(`/workspaces/${tenant}/social/compose?draft=${own}`);
  await expect(rows).toHaveCount(2);
  await page.getByTestId("composer-preview").getByRole("radio", { name: "X", exact: true }).click();
  await page.getByTestId("version-line").getByRole("button", { name: "Write its own text" }).click();
  await rows.nth(1).getByRole("button", { name: /^Remove Attachment/ }).click();
  await expect(rows.nth(1).getByTestId("phone-media-item")).toHaveCount(0);
  await save(page);
  const document = await read(own);
  expect(document.thread).toEqual([{ text: "Two", media: [{ fileId: b }] }]);
  expect(document.variants.twitter.thread).toEqual(["Two"]);
});

test("on a phone: a network's own pictures belong to it alone", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { tenant, api, a, c, draft, read } = await setup(page);
  // The picture chosen on the phone arrives ready: storage is stood in for.
  const uploaded = (status: string) => ({ id: c, name: "third.png", mime: "image/png", size: 1000, status, mediaMetadata: status === "ready" ? { width: 1080, height: 1080 } : null });
  await page.route(`**${api}/media`, (route) => route.fulfill({ status: 201, json: { file: uploaded("pending"), upload: { kind: "single" } } }));
  await page.route(`**${api}/media/*/parts`, (route) => route.fulfill({ json: { upload: { url: `${origin}/__put`, method: "PUT", headers: {} } } }));
  await page.route("**/__put", (route) => route.fulfill({ status: 200, headers: { etag: '"abc"' }, body: "" }));
  await page.route(`**${api}/media/*/confirm`, (route) => route.fulfill({ json: { file: uploaded("ready") } }));
  const id = await draft();
  await page.goto(`/workspaces/${tenant}/social/compose?draft=${id}`);
  const composer = page.getByTestId("phone-composer");
  await expect(composer.getByTestId("phone-thread-part")).toHaveCount(2);
  await composer.locator('[data-testid="phone-chip"][data-chip="twitter"]').click();
  await composer.getByRole("button", { name: "Write its own text" }).click();
  await composer.getByTestId("phone-input-media").setInputFiles({ name: "third.png", mimeType: "image/png", buffer: png(320, 180, [233, 196, 106], [38, 70, 83]) });
  await expect(composer.getByRole("button", { name: "Remove third.png" })).toBeVisible();
  await expect(page.getByText("Wait for uploads to finish.")).toHaveCount(0);
  // Off with the shared picture, on this network only.
  await composer.getByRole("button", { name: /^Remove Attachment 1/ }).first().click();
  await composer.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save draft" }).click();
  await expect.poll(async () => (await read(id)).variants.twitter?.media?.map((item: { fileId: string }) => item.fileId)).toEqual([c]);
  expect((await read(id)).media).toEqual([{ fileId: a }]);
});

test("on a computer: a network's own tab shows and changes its own pictures", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { tenant, api, a, c, draft, read } = await setup(page);
  const uploaded = (status: string) => ({ id: c, name: "third.png", mime: "image/png", size: 1000, status, mediaMetadata: status === "ready" ? { width: 1080, height: 1080 } : null });
  await page.route(`**${api}/media`, (route) => route.fulfill({ status: 201, json: { file: uploaded("pending"), upload: { kind: "single" } } }));
  await page.route(`**${api}/media/*/parts`, (route) => route.fulfill({ json: { upload: { url: `${origin}/__put`, method: "PUT", headers: {} } } }));
  await page.route("**/__put", (route) => route.fulfill({ status: 200, headers: { etag: '"abc"' }, body: "" }));
  await page.route(`**${api}/media/*/confirm`, (route) => route.fulfill({ json: { file: uploaded("ready") } }));
  const id = await draft();
  await page.goto(`/workspaces/${tenant}/social/compose?draft=${id}`);
  const composer = page.getByTestId("composer");
  await expect(composer.getByTestId("phone-thread-part")).toHaveCount(2);
  await page.getByTestId("composer-preview").getByRole("radio", { name: "X", exact: true }).click();
  // Following the shared post: no picture tools of its own.
  await expect(composer.getByTestId("media-item")).toHaveCount(0);
  await expect(composer.getByRole("button", { name: "Add media" })).toHaveCount(0);
  await page.getByTestId("version-line").getByRole("button", { name: "Write its own text" }).click();
  await expect(composer.getByTestId("media-item")).toHaveCount(1);
  await composer.getByTestId("media-input").setInputFiles({ name: "third.png", mimeType: "image/png", buffer: png(320, 180, [233, 196, 106], [38, 70, 83]) });
  await expect(composer.getByTestId("media-item")).toHaveCount(2);
  await expect(page.getByText("Wait for uploads to finish.")).toHaveCount(0);
  await composer.getByTestId("media-item").first().getByRole("button", { name: /^Remove/ }).click();
  await save(page);
  const stored = await read(id);
  expect(stored.media).toEqual([{ fileId: a }]);
  expect(stored.variants.twitter.media).toEqual([{ fileId: c }]);
});

test("on a phone: post settings with no account chosen lead to choosing one", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { tenant } = await setup(page);
  await page.goto(`/workspaces/${tenant}/social/compose`);
  const composer = page.getByTestId("phone-composer");
  await composer.getByTestId("phone-settings").click();
  const settings = page.getByTestId("phone-post-settings");
  await expect(settings.getByTestId("unused-settings")).toHaveCount(0);
  await expect(settings.getByRole("link", { name: "Connect another account" })).toHaveCount(0);
  await settings.getByRole("button", { name: "Choose accounts" }).click();
  await expect(page.getByTestId("phone-account-sheet")).toBeVisible();
  // Done leads back to where the person came from.
  await page.getByTestId("phone-account-sheet").getByRole("button", { name: "Done" }).click();
  await expect(settings).toBeVisible();
});
