// Pictures of the planner and New post for review: 390 and 1440, light and dark, at double sharpness, into SOCIAL_SHOTS (audit-shots/ by default,
// which git ignores). Files are screen-width-theme.png. Fake provider and synthetic data only; nothing is sent.
import { deflateSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { addDays, format, startOfWeek } from "date-fns";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce", timezoneId: "UTC", deviceScaleFactor: 2 });
const releaseAfter = releaseSocialConnectionsAfterEach();
const shots = process.env.SOCIAL_SHOTS ?? "audit-shots";
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf: Buffer) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(4); head.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(body)); return Buffer.concat([head, body, tail]); };
function png(width: number, height: number, from: [number, number, number], to: [number, number, number]) {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) { const row = Buffer.alloc(1 + width * 3); for (let x = 0; x < width; x++) { const t = (x / width + y / height) / 2; for (let i = 0; i < 3; i++) row[1 + x * 3 + i] = Math.round(from[i] + (to[i] - from[i]) * t); } rows.push(row); }
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}
const photo = png(320, 180, [233, 196, 106], [38, 70, 83]);
const long = "This Sunday we gather at ten for songs, prayer and a word from the book of Ruth. Children have their own class downstairs. "
  + "Afterwards there is lunch in the hall, so stay and meet the people sitting next to you. If you need a ride, message the welcome team by Saturday evening. "
  + "Bring a friend, a neighbor or anyone who has been looking for a church to call home.";
const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#ffd8a8"/><circle cx="150" cy="60" r="28" fill="#fff4e6"/><path d="M0 150 Q70 100 200 140 V200 H0Z" fill="#20c997"/></svg>')}`;

async function shoot(page: Page, screen: string, width: number) {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.setAttribute("data-theme", value); }, theme);
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
    await expect(page.getByText("Checking the post.")).toHaveCount(0);
    await settleForAxe(page);
    await page.screenshot({ path: `${shots}/${screen}-${width}-${theme}.png`, animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.setAttribute("data-theme", "light"); });
}

test("pictures of the planner and New post", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const email = await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`, root = `/workspaces/${tenant}/social`;
  const connect = async (platform: string) => (await (await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` } })).json()).connection.id as string;
  const twitter = await connect("twitter"), facebook = await connect("facebook");
  // The accounts carry the ministry's name, and one post has a photo.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  await admin.query("update social_connections set display_name='Grace Community Church' where tenant_id=$1", [tenant]);
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  const fileId = randomUUID();
  await admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata) values ($1,$2,$3,$4,'church.jpg','image/jpeg',1000,$5,'ready',true,$6)`,
    [fileId, tenant, owner, `workspaces/${tenant}/files/${fileId}`, "a".repeat(64), JSON.stringify({ width: 1080, height: 1080 })]);
  // A second file for the upload on a thread post: storage is stood in for, so it arrives ready.
  const choirId = randomUUID(), choir = { width: 1080, height: 1080 };
  await admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata) values ($1,$2,$3,$4,'choir.png','image/png',1000,$5,'ready',true,$6)`,
    [choirId, tenant, owner, `workspaces/${tenant}/files/${choirId}`, "b".repeat(64), JSON.stringify(choir)]);
  const uploaded = (status: string) => ({ id: choirId, name: "choir.png", mime: "image/png", size: 1000, status, mediaMetadata: status === "ready" ? choir : null });
  await page.route(`**${api}/media`, (route) => route.fulfill({ status: 201, json: { file: uploaded("pending"), upload: { kind: "single" } } }));
  await page.route(`**${api}/media/*/parts`, (route) => route.fulfill({ json: { upload: { url: `${origin}/__put`, method: "PUT", headers: {} } } }));
  await page.route("**/__put", (route) => route.fulfill({ status: 200, headers: { etag: '"abc"' }, body: "" }));
  await page.route(`**${api}/media/*/confirm`, (route) => route.fulfill({ json: { file: uploaded("ready") } }));
  await admin.end();
  await page.route(`**/api/workspaces/${tenant}/files/*/download`, (route) => route.fulfill({ json: { url: picture } }));
  const monday = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), 7);
  const at = (day: number, time: string) => `${format(addDays(monday, day), "yyyy-MM-dd")}T${time}:00.000Z`;
  const post = async (content: string, connectionIds: string[], when: string, photo = false) => {
    const created = await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, media: photo ? [{ fileId }] : [], connectionIds, variants: {} } })).json();
    expect((await page.request.patch(`${api}/drafts/${created.draft.id}`, { headers: { origin }, data: { action: "schedule", version: created.draft.version, target: { kind: "time", scheduledFor: when, timezone: "UTC" } } })).status()).toBe(200);
    return created.draft.id as string;
  };
  const texts = ["Carols in the hall tonight at six.", "Thank you to everyone who packed food boxes.", "Prayer night photos are up.", "Choir practice moves to Thursday.", "Youth night this Friday.", "New Year lunch: bring a dish."];
  for (const [index, text] of texts.entries()) await post(text, index % 2 ? [facebook] : [twitter, facebook], at(0, `${String(8 + index * 2).padStart(2, "0")}:00`));
  await post("Volunteers: the sign-up sheet for the winter night shelter is open.", [facebook], at(1, "09:00"));
  await post("Sunday's songs and reading are ready for the music team.", [twitter], at(3, "12:00"), true);
  await post("The food pantry is open on Friday from four until six.", [twitter, facebook], at(4, "15:00"));
  const waiting = await post("A word for the week ahead.", [facebook], at(2, "10:00"));
  await page.request.put(`${api}/approvals/settings`, { headers: { origin }, data: { mode: "required", selfApproval: "always", version: 0 } });
  await page.request.post(`${api}/approvals`, { headers: { origin }, data: { draftId: waiting } });
  const week = (from: Date) => `${root}/planner?view=calendar&mode=week&week=${format(from, "yyyy-MM-dd")}`;

  for (const width of [390, 1440]) {
    const phone = width < 1024;
    await page.setViewportSize({ width, height: phone ? 844 : 900 });
    await page.goto(week(monday));
    await expect(phone ? page.getByTestId("planner-card").first() : page.getByTestId("planner-header")).toBeVisible();
    if (!phone) await expect(page.locator('[data-slot="week-view"] [data-post-id]').first()).toBeInViewport();
    if (phone) { await shoot(page, "planner-day-full", width); await page.locator('[data-testid="agenda-day"]').nth(2).click(); await expect(page.getByTestId("planner-card")).toHaveCount(1); }
    await shoot(page, "planner-week", width);
    await page.goto(week(addDays(monday, 28)));
    await expect(phone ? page.getByTestId("planner-phone") : page.getByTestId("planner-header")).toBeVisible();
    await shoot(page, "planner-empty", width);

    // New post: empty, too long with the split shown, the thread, one network's own text, the preview per network, when to send.
    await page.goto(`${root}/compose`);
    const composer = page.getByTestId(phone ? "phone-composer" : "composer");
    await expect(composer).toBeVisible();
    await shoot(page, "new-post", width);
    if (phone) {
      await page.getByRole("button", { name: /^Choose accounts/ }).click();
      for (const platform of ["twitter", "facebook"]) await page.locator(`[data-testid="phone-account-row"][data-platform="${platform}"]`).click();
      await page.getByTestId("phone-account-sheet").getByRole("button", { name: "Done" }).click();
    } else for (const platform of ["twitter", "facebook"]) await page.locator(`button[data-platform="${platform}"]`).click();
    await page.getByLabel("Post text").fill(long);
    await expect(composer.getByTestId("over-line")).toBeVisible();
    await composer.getByRole("button", { name: "Split into a thread" }).click();
    await expect(page.getByTestId("split-preview")).toBeVisible();
    await shoot(page, "split-preview", width);
    await page.getByTestId("split-preview").getByRole("button", { name: "Use this thread" }).click();
    await expect(composer.getByTestId("phone-thread-part").first()).toBeVisible();
    await shoot(page, "thread", width);
    // A picture on the second post of the thread, and a first comment with words in it.
    await composer.getByTestId("phone-thread-part").nth(1).getByTestId("thread-part-file").setInputFiles({ name: "choir.png", mimeType: "image/png", buffer: photo });
    await expect(composer.getByTestId("phone-thread-part").nth(1).getByTestId("phone-media-item")).toHaveCount(1);
    await expect(composer.getByTestId("phone-thread-part").nth(1).locator("img")).toBeVisible();
    await expect(page.getByText("Wait for uploads to finish.")).toHaveCount(0);
    await composer.getByTestId("phone-thread-part").nth(1).locator("img").evaluate((node) => node.scrollIntoView({ block: "center" }));
    await shoot(page, "thread-picture", width);
    if (phone) {
      await page.getByTestId("phone-settings").click();
      const comment = page.getByTestId("phone-post-settings").getByTestId("phone-setting").filter({ hasText: "First comment" });
      await comment.getByRole("switch").click();
      await comment.getByRole("textbox").fill("Directions and parking are in the link in our bio.");
      await shoot(page, "first-comment", width);
      await page.getByTestId("phone-post-settings").getByRole("button", { name: "Back" }).click();
    } else {
      await page.getByTestId("composer").getByRole("button", { name: "First comment" }).click();
      const options = page.getByTestId("post-options");
      await options.getByRole("textbox", { name: "First comment" }).fill("Directions and parking are in the link in our bio.");
      await options.scrollIntoViewIfNeeded();
      await shoot(page, "first-comment", width);
    }
    if (phone) { await page.getByRole("radio", { name: "Preview" }).click(); await expect(page.getByTestId("phone-preview")).toBeVisible(); await shoot(page, "preview-thread", width); await page.getByRole("radio", { name: "Write" }).click(); }
    else { await page.getByTestId("composer-preview").getByRole("radio", { name: "X", exact: true }).click(); await shoot(page, "preview-thread", width); }
    if (phone) {
      await page.locator('[data-testid="phone-chip"][data-chip="facebook"]').click();
      await page.getByRole("button", { name: "Write its own text" }).click();
      await page.getByRole("textbox", { name: "Text for Facebook" }).fill("Sunday at ten. Lunch after!");
      await shoot(page, "own-text", width);
      await page.getByRole("radio", { name: "Preview" }).click();
      await page.getByTestId("phone-preview").getByRole("radio", { name: "Facebook", exact: true }).click();
      await shoot(page, "preview-network", width);
      await page.getByRole("radio", { name: "Write" }).click();
    } else {
      await page.getByTestId("composer-preview").getByRole("radio", { name: "Facebook", exact: true }).click();
      await page.getByTestId("version-line").getByRole("button", { name: "Write its own text" }).click();
      await page.getByRole("textbox", { name: "Text for Facebook" }).fill("Sunday at ten. Lunch after!");
      await shoot(page, "own-text", width);
      await shoot(page, "preview-network", width);
    }
    await page.getByTestId("when-row").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shoot(page, "schedule-sheet", width);
    await page.keyboard.press("Escape");
    // Connecting an account opens over the screen.
    await page.goto(`${root}/compose`);
    if (phone) await page.getByTestId("phone-author").click();
    await page.getByTestId("connect-account").first().click();
    await expect(page.getByRole("dialog").last()).toBeVisible();
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
    await shoot(page, "connect-sheet", width);
  }
});
