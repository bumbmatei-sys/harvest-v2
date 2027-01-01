// A reopened draft shows the pictures it names, not icons. The files read is real (same rights as opening the draft); only the stored bytes are stood
// in for, as the browser-test storage holds none. Fake provider and synthetic data; nothing is sent.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const releaseAfter = releaseSocialConnectionsAfterEach();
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
test("a reopened draft shows its pictures; one whose file is not sent back keeps an icon", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const { tenant, a, draft } = await setup(page);
  const id = await draft();
  const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#2f6f8f"/></svg>')}`;
  await page.route(`**/social/drafts/${id}/files`, async (route) => {
    const real = await route.fetch({ maxRetries: 1 });
    expect(real.status()).toBe(200);
    const body = await real.json() as { files: { id: string; url: string }[] };
    expect(body.files).toHaveLength(2);
    await route.fulfill({ response: real, json: { files: body.files.filter((file) => file.id === a).map((file) => ({ ...file, url: picture })) } });
  });
  await page.goto(`/workspaces/${tenant}/social/compose?draft=${id}`);
  const composer = page.getByTestId("composer");
  const shown = composer.getByTestId("media-item");
  await expect(shown.locator("img")).toBeVisible({ timeout: 120_000 });
  await expect(composer.getByRole("button", { name: "Remove first.png" })).toBeVisible();
  // The second post's file was not sent back.
  await expect(composer.getByTestId("phone-thread-part").nth(1).getByTestId("media-tile")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("phone-composer").getByTestId("phone-media-item").locator("img")).toBeVisible();
});
