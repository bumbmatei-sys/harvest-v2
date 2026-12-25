import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// Harvest Mobile M7: the phone layout of the social composer (Eden 05 to 14) at 390 x 844 in light and dark, against the real Publish routes with the
// non-production fake provider. The media routes are answered by the test (as in social-publish-screens.spec.ts); everything else is the real server.
// Desktop at 1440 keeps the existing composer. Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const shots = process.env.COMPOSER_SHOTS ?? "/tmp/phone-composer-shots";
const credential = "harvest-test-credential";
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

async function axe(page: Page, name: string) {
  await settleForAxe(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
}
/** Every visible control inside `scope` is at least 44px tall (switches and checkboxes sit inside a 44px label that toggles them). */
async function tapTargets(scope: Locator, name: string) {
  for (const item of await scope.locator('button:not([role="switch"]):not([role="checkbox"][data-slot="checkbox"]), a[href], input:not([type="file"]):not([type="checkbox"]), select, [role="menuitem"]').all()) {
    if (!(await item.isVisible())) continue;
    const box = await item.boundingBox();
    if (box) expect(box.height, `${name}: ${await item.getAttribute("aria-label") ?? await item.innerText().catch(() => "")}`).toBeGreaterThanOrEqual(43.5);
  }
}

test("phone composer: accounts, tabs, own text, attachments, post settings and schedule at 390 in light and dark; desktop unchanged", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`, base = `/workspaces/${tenant}/social`;
  for (const platform of ["facebook", "instagram", "twitter", "youtube"]) {
    expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential, accountRef: `test-${platform}` } })).status()).toBe(201);
  }
  expect((await page.request.post(`${api}/schedules`, { headers: { origin }, data: { name: "Ministry schedule", timezone: "UTC", slots: [0, 1, 2, 3, 4, 5, 6].flatMap((day) => [{ day, time: "09:00" }, { day, time: "17:30" }]) } })).status()).toBe(201);

  // One seeded ready photo; the media routes are answered here (no media inspector exists in tests).
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  const photoId = randomUUID();
  await admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata) values ($1,$2,$3,$4,$5,$6,$7,$8,'ready',true,$9)`,
    [photoId, tenant, owner, `workspaces/${tenant}/files/${photoId}`, "church-sunrise.jpg", "image/jpeg", 120_000, "a".repeat(64), JSON.stringify({ width: 1080, height: 1080 })]);
  await admin.end();
  await page.route(`**${api}/media`, (route) => route.fulfill({ status: 201, json: { file: { id: photoId, name: "church-sunrise.jpg", mime: "image/jpeg", size: 1, status: "pending", mediaMetadata: null }, upload: { kind: "single" } } }));
  await page.route(`**${api}/media/*/parts`, (route) => route.fulfill({ json: { upload: { url: `${origin}/__put`, method: "PUT", headers: {} } } }));
  await page.route("**/__put", (route) => route.fulfill({ status: 200, headers: { etag: '"abc"', "access-control-allow-origin": "*", "access-control-expose-headers": "ETag" }, body: "" }));
  await page.route(`**${api}/media/*/confirm`, (route) => route.fulfill({ json: { file: { id: photoId, name: "church-sunrise.jpg", mime: "image/jpeg", size: 1, status: "ready", mediaMetadata: { width: 1080, height: 1080 } } } }));

  const composer = page.getByTestId("phone-composer");
  const chip = (platform: string) => composer.locator(`[data-testid="phone-chip"][data-chip="${platform}"]`);
  const sunday = "Come and see: Sunday worship at 10am, all are welcome.";
  const shot = (name: string, scheme: string) => page.screenshot({ path: `${shots}/${name}-390-${scheme}.png`, animations: "disabled" });

  for (const scheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(`${base}/compose`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await expect(composer).toBeVisible();
    // Full screen on phones: the desktop frame is not rendered and the shell header is out of the reading order.
    await expect(page.getByRole("heading", { name: "Planner", level: 1 })).toHaveCount(0);
    expect(await page.locator("[data-shell-header]").evaluate((node) => (node as HTMLElement).inert)).toBe(true);
    await expect(composer.getByRole("heading", { name: "New post" })).toBeVisible();
    // Schedule is the full-width button under the toolbar and the When row (approved drawing, 23 Dec 2026); the header keeps close at the left and More at the far right.
    const toolbar = page.getByTestId("phone-toolbar"), scheduleButton = composer.getByRole("button", { name: "Schedule", exact: true });
    await expect(scheduleButton).toBeVisible();
    await expect(composer.locator("header").getByRole("button", { name: "Schedule" })).toHaveCount(0);
    const [scheduleBox, toolbarBox, closeBox, moreBox] = [await scheduleButton.boundingBox(), await toolbar.boundingBox(),
      await composer.getByRole("link", { name: "Close" }).boundingBox(), await composer.getByRole("button", { name: "More" }).boundingBox()];
    expect(scheduleBox!.height).toBeGreaterThanOrEqual(44);
    expect(scheduleBox!.width).toBeGreaterThan(300);
    expect(scheduleBox!.y).toBeGreaterThan(toolbarBox!.y);
    expect(closeBox!.x).toBeLessThan(40);
    expect(moreBox!.x + moreBox!.width).toBeGreaterThan(390 - 24);
    await expect(chip("shared")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("phone-author")).toHaveAccessibleName(/Choose accounts/);

    // ---- Account sheet ----------------------------------------------------------------------------------------------------
    await page.getByTestId("phone-author").click();
    const sheet = page.getByTestId("phone-account-sheet");
    await expect(sheet.getByRole("heading", { name: "Select accounts" })).toBeVisible();
    await expect(sheet.getByRole("radio", { name: "Article" })).toHaveCount(0);
    for (const platform of ["facebook", "instagram", "twitter", "youtube"]) await sheet.locator(`[data-testid="phone-account-row"][data-platform="${platform}"]`).click();
    await expect(sheet.locator('[data-testid="phone-account-row"][aria-checked="true"]')).toHaveCount(4);
    await tapTargets(sheet, "account sheet");
    await axe(page, `account sheet ${scheme}`);
    await shot("account-sheet", scheme);
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId("phone-author")).toHaveAccessibleName(/Facebook, Instagram and 2 more/);
    await expect(composer.getByTestId("phone-chip")).toHaveCount(5);

    // ---- Shared tab -------------------------------------------------------------------------------------------------------
    await composer.getByLabel("Post text").fill(sunday);
    // A count shows only near the limit: nothing to say about a short post.
    await expect(page.getByTestId("phone-counter")).toHaveText("");
    await tapTargets(composer, "shared tab");
    await axe(page, `shared ${scheme}`);
    await shot("shared", scheme);

    // ---- Platform tab: customise, then reset to shared -------------------------------------------------------------------------
    await chip("twitter").click();
    await expect(composer).toHaveAttribute("data-tab", "twitter");
    await expect(page.getByTestId("phone-sync-line")).toContainText("Same as the others");
    await expect(page.getByTestId("phone-card-counter")).toHaveCount(0);
    await page.getByTestId("phone-sync-line").getByRole("button", { name: "Write its own text" }).click();
    await expect(page.getByTestId("phone-sync-line")).toContainText("Own version for X");
    await composer.getByRole("textbox", { name: "Text for X" }).fill("Worship Sunday 10am. All welcome.");
    await composer.getByRole("textbox", { name: "Text for X" }).fill("x".repeat(292));
    await expect(page.getByTestId("phone-card-counter")).toContainText("12 too long");
    await composer.getByRole("textbox", { name: "Text for X" }).fill("x".repeat(259));
    await expect(page.getByTestId("phone-card-counter")).toHaveText("259 of 280");
    await expect(page.getByTestId("phone-counter")).toHaveText("");
    await composer.getByRole("textbox", { name: "Text for X" }).fill("Worship Sunday 10am. All welcome.");
    await expect(page.getByTestId("phone-card-counter")).toHaveCount(0);
    await expect(chip("twitter")).toHaveAttribute("data-own", "true");
    await expect(chip("twitter").getByTestId("own-text-dot")).toBeVisible();
    // Its own version has the same picture and emoji tools as the shared post.
    await expect(page.getByTestId("phone-attach")).toHaveCount(1);
    await tapTargets(composer, "platform tab");
    await axe(page, `platform tab ${scheme}`);
    await shot("platform-tab", scheme);
    await page.getByTestId("phone-sync-line").getByRole("button", { name: "Use shared text" }).click();
    await expect(page.getByTestId("phone-sync-line")).toContainText("Same as the others");
    await expect(chip("twitter")).not.toHaveAttribute("data-own", "true");
    await expect(page.getByTestId("phone-synced-text")).toHaveText(sunday);
    // X has nothing of its own to set, so no card; Facebook has its first comment under "More for Facebook".
    await expect(composer.getByTestId("destination-card")).toHaveCount(0);
    await chip("facebook").click();
    await composer.getByRole("button", { name: /More for Facebook/ }).click();
    await expect(composer.getByTestId("destination-card").getByRole("textbox", { name: "First comment for Facebook" })).toBeVisible();
    // YouTube needs a title: Required, a counter and a red border until it is filled.
    await chip("youtube").click();
    const title = composer.getByTestId("phone-card-title");
    await expect(title).toContainText("Short title");
    await expect(title).toContainText("Required");
    await expect(title.getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
    await title.getByRole("textbox").fill("Sunday sermon");
    await expect(title).toContainText("13/100");
    await expect(title.getByRole("textbox")).not.toHaveAttribute("aria-invalid", "true");

    // ---- Attachment menu --------------------------------------------------------------------------------------------------------
    await chip("shared").click();
    await page.getByTestId("phone-attach").click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText(["Photo or video", "PDF document", "Files"]);
    await tapTargets(menu, "attachment menu");
    await axe(page, `attachment menu ${scheme}`);
    await shot("attachment-menu", scheme);
    const chooser = page.waitForEvent("filechooser");
    await menu.getByRole("menuitem", { name: "Photo or video" }).click();
    await (await chooser).setFiles({ name: "church-sunrise.jpg", mimeType: "image/png", buffer: png(96, 96, [233, 196, 106], [38, 70, 83]) });
    await expect(page.getByTestId("phone-media-item")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Remove church-sunrise.jpg" })).toBeVisible();

    // ---- Post settings (full page) --------------------------------------------------------------------------------------------------
    await expect(page.getByTestId("settings-dot")).toHaveCount(1); // the YouTube title counts as a setting
    await page.getByTestId("phone-settings").click();
    const settings = page.getByTestId("phone-post-settings");
    await expect(settings.getByRole("heading", { name: "Post settings" })).toBeAttached();
    // The phone shell hides every h1: the line people see is its own.
    await expect(settings.getByTestId("post-settings-title")).toBeVisible();
    await expect(settings.getByTestId("phone-title-field")).toContainText("YouTube");
    const card = (name: string) => settings.getByTestId("phone-setting").filter({ hasText: name });
    await card("First comment").getByRole("switch").click();
    await card("First comment").getByRole("textbox").fill("Directions are in our bio.");
    await expect(card("First comment")).toHaveAttribute("data-state", "on");
    await expect(card("Made with AI")).toBeVisible();
    await expect(card("Auto repost")).toBeVisible();
    // A setting none of the chosen accounts takes is not there.
    await expect(card("Link")).toHaveCount(0);
    await expect(settings.getByTestId("option-row").filter({ hasText: "Auto-DM" })).toBeVisible();
    await tapTargets(settings, "post settings");
    await axe(page, `post settings ${scheme}`);
    await shot("post-settings", scheme);
    await settings.getByRole("button", { name: "Back" }).click();
    await expect(page.getByTestId("settings-dot")).toBeVisible();

    // ---- Schedule sheet (fake provider) -----------------------------------------------------------------------------------------------
    // YouTube takes only video, so it leaves this post before scheduling.
    await page.getByTestId("phone-author").click();
    await sheet.locator('[data-testid="phone-account-row"][data-platform="youtube"]').click();
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("blocked-reason")).toHaveCount(0);
    await page.getByTestId("phone-composer").getByRole("button", { name: "Schedule", exact: true }).click();
    const schedule = page.getByTestId("phone-schedule-sheet");
    await expect(schedule.getByRole("heading", { name: "Schedule post" })).toBeVisible();
    await expect(schedule.getByRole("radio", { name: /Next available slot/ })).toHaveAttribute("aria-checked", "true");
    await schedule.getByRole("radio", { name: /Choose a date and time/ }).click();
    await expect(schedule.getByTestId("phone-schedule-time")).toBeVisible();
    await schedule.getByRole("radio", { name: /Next available slot/ }).click();
    await schedule.getByTestId("phone-schedule-menu").click();
    await page.getByRole("menuitem", { name: "Ministry schedule" }).click();
    await expect(schedule.getByTestId("phone-schedule-menu")).toHaveText("Ministry schedule");
    // The ministry's zone is this device's zone here, so it is not named.
    await expect(schedule.getByTestId("phone-zone-line")).toHaveCount(0);
    await expect(schedule.getByRole("button", { name: "Save as draft" })).toBeVisible();
    await expect(schedule.getByRole("button", { name: "Publish now" })).toBeVisible();
    await tapTargets(schedule, "schedule sheet");
    await axe(page, `schedule sheet ${scheme}`);
    await shot("schedule-sheet", scheme);
    await schedule.getByRole("button", { name: "Schedule", exact: true }).click();
    await expect(page.getByTestId("composer-notice")).toContainText("Post scheduled.");
    await expect(composer.getByLabel("Post text")).toHaveValue("");
  }

  // ---- Desktop at 1440 is the existing composer --------------------------------------------------------------------------------------
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${base}/compose`);
  await expect(page.getByRole("heading", { name: "New post", level: 1 })).toBeVisible();
  await expect(page.getByTestId("composer")).toBeVisible();
  await expect(page.getByTestId("phone-composer")).toHaveCount(0);
  expect(await page.locator("[data-shell-header]").evaluate((node) => (node as HTMLElement).inert)).toBe(false);
  await page.screenshot({ path: `${shots}/desktop-1440-light.png`, animations: "disabled" });
  expect(errors).toEqual([]);
});
