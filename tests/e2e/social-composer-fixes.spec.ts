// New post keeps what was written: a failed save says so, leaving keeps a draft and asks only when that fails, and another draft starts with no Undo.
// On a phone: the preview is the post alone, Schedule is 48px and asks for an account only when pressed, and the header buttons are the shared ones.
// Fake provider only; nothing is sent.
import { deflateSync } from "node:zlib";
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
const draftsRoute = "**/api/workspaces/*/social/drafts";

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  expect((await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).status()).toBe(201);
  return tenant;
}
const drafts = async (page: Page, tenant: string) => (await (await page.request.get(`/api/workspaces/${tenant}/social/drafts?limit=20`)).json()).drafts as { id: string; summary: string }[];
const breakSaving = (page: Page) => page.route(draftsRoute, (route) => route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: "x" } }) : route.fallback());

test("on a computer: a failed save says so, leaving keeps a draft, and another draft has nothing to undo", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await ministry(page), compose = `/workspaces/${tenant}/social/compose`;
  await page.goto(compose);
  // Nothing typed: nothing to say about saving, and no account is asked for yet.
  await expect(page.getByTestId("save-state")).toHaveText("");
  await expect(page.getByTestId("blocked-reason")).toHaveCount(0);
  await expect(page.getByTestId("composer-preview")).toContainText("Grace Community Church");
  await page.getByTestId("composer-header").getByRole("button", { name: "Schedule" }).click({ force: true });
  await expect(page.getByTestId("blocked-reason")).toContainText("account");
  // The press is answered where it can be seen, in the warning color.
  await expect(page.getByTestId("blocked-reason")).toBeInViewport();
  await expect(page.getByTestId("blocked-reason")).toHaveClass(/text-warning/);

  await page.getByLabel("Post text").fill("Lunch after the service on Sunday.");
  // The next change puts the line back to grey; it is still there.
  await expect(page.getByTestId("blocked-reason")).not.toHaveClass(/text-warning/);
  await expect(page.getByTestId("blocked-reason")).toBeVisible();
  await breakSaving(page);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Save draft" }).click();
  await expect(page.getByTestId("save-state")).toHaveText("Couldn't save");
  await expect(page.getByTestId("composer-header")).not.toContainText("Saved");
  // Leaving while it cannot be saved asks first; staying keeps the words.
  await page.getByRole("link", { name: "Back to the planner" }).click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(page.getByLabel("Post text")).toHaveValue("Lunch after the service on Sunday.");
  await page.unroute(draftsRoute);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("save-state")).toHaveText("Saved");

  // New words, then Back: kept as a draft, and said so.
  await page.getByLabel("Post text").fill("Choir practice moves to Thursday.");
  await page.getByRole("link", { name: "Back to the planner" }).click();
  // The message first: it is short-lived, and a slow planner page can outlast it.
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.waitForURL(/\/social\/planner/);
  await expect.poll(async () => (await drafts(page, tenant)).map((draft) => draft.summary)).toEqual(["Choir practice moves to Thursday."]);

  const second = (await (await page.request.post(`/api/workspaces/${tenant}/social/drafts`, { headers: { origin }, data: { type: "post", content: "Another post.", media: [], connectionIds: [], variants: {} } })).json()).draft.id as string;
  const [first] = (await drafts(page, tenant)).filter((draft) => draft.id !== second);
  await page.goto(`${compose}?draft=${first.id}`);
  await expect(page.getByLabel("Post text")).toHaveValue("Choir practice moves to Thursday.");
  await page.getByLabel("Post text").fill("Choir practice moves to Friday.");
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByTestId("composer-header").getByRole("button", { name: /^Drafts/ }).click();
  await page.locator(`a[href$="draft=${second}"]`).click();
  await expect(page.getByLabel("Post text")).toHaveValue("Another post.");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("on a phone: Back keeps a draft, preview is the post alone, Schedule is 48px and the header buttons are the shared ones", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page), compose = `/workspaces/${tenant}/social/compose`;
  await page.goto(compose);
  const composer = page.getByTestId("phone-composer");
  await expect(composer).toBeVisible();
  await expect(page.getByTestId("blocked-reason")).toHaveCount(0);
  const schedule = composer.getByTestId("phone-schedule");
  expect((await schedule.boundingBox())!.height).toBe(48);
  expect(await schedule.evaluate((node) => getComputedStyle(node, "::before").content)).toBe("none");
  await schedule.click();
  await expect(page.getByTestId("blocked-reason")).toContainText("account");
  await expect(page.getByTestId("phone-schedule-sheet")).toHaveCount(0);

  // Back and More are the same round buttons, on the header's own surface.
  const circles = await Promise.all([composer.getByRole("link", { name: "Close" }), composer.getByRole("button", { name: "More", exact: true })].map((button) =>
    button.evaluate((node) => { const style = getComputedStyle(node, "::before"); return [style.backgroundColor, style.borderRadius, style.boxShadow, node.getBoundingClientRect().width].join(" "); })));
  expect(circles[0]).toBe(circles[1]);
  expect(circles[0]).not.toContain("rgba(0, 0, 0, 0)");

  await page.getByLabel("Post text").fill("Prayer night photos are up.");
  await composer.getByRole("radio", { name: "Preview" }).click();
  await expect(page.getByTestId("phone-preview")).toContainText("Prayer night photos are up.");
  await expect(page.getByTestId("phone-toolbar")).toBeHidden();
  expect(await page.getByTestId("phone-preview").getByTestId("composer-preview").evaluate((node) => getComputedStyle(node).borderTopWidth)).toBe("0px");
  await composer.getByRole("radio", { name: "Write" }).click();

  await composer.getByRole("link", { name: "Close" }).click();
  await page.waitForURL(/\/social\/planner/);
  await expect.poll(async () => (await drafts(page, tenant)).map((draft) => draft.summary)).toEqual(["Prayer night photos are up."]);

  // The planner's filter and More are one joined pair, as the bell and profile are.
  await page.goto(`/workspaces/${tenant}/social/planner?view=calendar`);
  // The phone rule that shrinks small buttons does not reach the month title or the day's write card.
  await expect(page.getByTestId("calendar-title")).toHaveCSS("font-size", "22px");
  await expect(page.getByTestId("day-agenda").getByRole("link", { name: /^Write for/ })).toHaveCSS("font-size", "16px");
  const planner = page.getByTestId("planner-phone");
  const pair = await Promise.all(["Filter", "More"].map((name) => planner.locator("[data-slot=button-group] > *").and(planner.getByRole("button", { name })).evaluate((node) => {
    const style = getComputedStyle(node), box = node.getBoundingClientRect();
    return { left: box.left, right: box.right, start: style.borderStartStartRadius, end: style.borderStartEndRadius };
  })));
  expect(pair[1].left - pair[0].right).toBeLessThanOrEqual(2);
  expect([pair[0].start, pair[0].end, pair[1].start, pair[1].end]).toEqual(["22px", "8px", "8px", "22px"]);
});

async function both(page: Page) {
  const tenant = await ministry(page);
  expect((await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-twitter" } })).status()).toBe(201);
  return tenant;
}
const ring = (page: Page, platform: string) => page.locator(`button[data-platform="${platform}"]`);
async function save(page: Page) {
  const answered = page.waitForResponse((response) => /\/social\/drafts(\/[^/]+)?$/.test(new URL(response.url()).pathname) && ["POST", "PATCH"].includes(response.request().method()));
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Save draft" }).click();
  await answered;
  await expect(page.getByTestId("save-state")).toHaveText("Saved");
}

test("after Publish now, a second post is still kept when leaving", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/social/compose`);
  await ring(page, "facebook").click();
  await page.getByLabel("Post text").fill("First post, out now.");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Publish now" }).click();
  await page.getByTestId("review-dialog").getByRole("button", { name: "Publish to 1 account" }).click();
  await expect(page.getByRole("heading", { name: "Results" })).toBeVisible();
  await page.getByLabel("Post text").fill("Second post, typed afterwards.");
  await page.getByRole("link", { name: "Back to the planner" }).click();
  await page.waitForURL(/\/social\/planner/);
  await expect.poll(async () => (await drafts(page, tenant)).map((draft) => draft.summary)).toContain("Second post, typed afterwards.");
});

test("a draft reopens with everything written, also what the switched-on accounts will not receive", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await both(page), compose = `/workspaces/${tenant}/social/compose`;
  await page.goto(compose);
  for (const platform of ["twitter", "facebook"]) await ring(page, platform).click();
  const long = "We gather on Sunday at ten for songs and prayer. ".repeat(8).trim();
  await page.getByLabel("Post text").fill(long);
  await page.getByRole("button", { name: "Split into a thread" }).click();
  await page.getByTestId("split-preview").getByRole("button", { name: "Use this thread" }).click();
  await expect(page.getByTestId("no-threads").getByRole("radio", { name: "First part only" })).toBeChecked();
  const second = await page.getByTestId("phone-thread-part").nth(1).getByRole("textbox").inputValue();
  // X off: no chosen account takes a thread, and the second part must still be there.
  await ring(page, "twitter").click();
  await save(page);
  const id = (await drafts(page, tenant))[0].id;
  await page.goto(`${compose}?draft=${id}`);
  await expect(ring(page, "facebook")).toHaveAttribute("aria-checked", "true");
  await ring(page, "twitter").click();
  await expect(page.getByTestId("phone-thread-part").nth(1).getByRole("textbox")).toHaveValue(second);

  // Facebook's own words survive Facebook being switched off.
  await page.getByTestId("composer-preview").getByRole("radio", { name: "Facebook", exact: true }).click();
  await page.getByTestId("version-line").getByRole("button", { name: "Write its own text" }).click();
  await page.getByRole("textbox", { name: "Text for Facebook" }).fill("Only Facebook reads this.");
  await ring(page, "facebook").click();
  await save(page);
  await page.goto(`${compose}?draft=${id}`);
  await expect(ring(page, "twitter")).toHaveAttribute("aria-checked", "true");
  await ring(page, "facebook").click();
  await expect(ring(page, "facebook")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("composer-preview").getByRole("radio", { name: "Facebook", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Text for Facebook" })).toHaveValue("Only Facebook reads this.");
});

test("on a computer: a draft is not typed into before it is there, and each thread post takes its own picture and comment", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await both(page), compose = `/workspaces/${tenant}/social/compose`;
  const connections = (await (await page.request.get(`/api/workspaces/${tenant}/social/connections`)).json()).connections as { id: string }[];
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/social/drafts`, { headers: { origin }, data: { type: "post", content: "Advent week one", thread: ["Week two"], media: [], connectionIds: connections.map((item) => item.id), variants: {} } })).json()).draft.id as string;
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api/workspaces/${tenant}/social/drafts/${id}`, async (route) => { await held; await route.fallback(); });
  await page.goto(`${compose}?draft=${id}`);
  await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
  await expect(page.getByTestId("composer")).toHaveCount(0);
  release();
  const parts = page.getByTestId("phone-thread-part");
  await expect(parts.nth(1).getByRole("textbox")).toHaveValue("Week two");
  // A picture on the second post: it sits at that post, not with the first one's.
  await parts.nth(1).getByTestId("thread-part-file").setInputFiles({ name: "choir.jpg", mimeType: "image/png", buffer: png(96, 96, [233, 196, 106], [38, 70, 83]) });
  await expect(parts.nth(1).getByTestId("phone-media-item")).toHaveCount(1);
  await expect(page.getByTestId("media-item")).toHaveCount(0);
});

test("on a computer: a picked time is kept with the draft, shown again, and never used by itself", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await ministry(page), compose = `/workspaces/${tenant}/social/compose`;
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString(), past = new Date(Date.now() - 86_400_000).toISOString();
  const connection = (await (await page.request.get(`/api/workspaces/${tenant}/social/connections`)).json()).connections[0].id as string;
  const make = async (scheduledFor: string) => (await (await page.request.post(`/api/workspaces/${tenant}/social/drafts`, { headers: { origin }, data: { type: "post", content: "Sunday at nine.", media: [], connectionIds: [connection], variants: {}, kept: { when: { scheduledFor, timezone: "UTC" } } } })).json()).draft.id as string;
  const ahead = await make(soon), gone = await make(past);
  await page.goto(`${compose}?draft=${ahead}`);
  await expect(page.getByTestId("when-row")).not.toContainText("Choose a time");
  await expect(page.getByTestId("when-row")).not.toContainText("has passed");
  // Opening it scheduled nothing.
  expect((await (await page.request.get(`/api/workspaces/${tenant}/social/drafts/${ahead}`)).json()).draft).toMatchObject({ status: "draft", destinations: [] });
  await page.goto(`${compose}?draft=${gone}`);
  await expect(page.getByTestId("when-row")).toContainText("That time has passed");
  // Schedule asks again instead of using the old time.
  await page.getByTestId("composer-header").getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("on a computer: one draft's picked time never follows into another, and a draft with a time opens as saved", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await ministry(page), compose = `/workspaces/${tenant}/social/compose`;
  const connection = (await (await page.request.get(`/api/workspaces/${tenant}/social/connections`)).json()).connections[0].id as string;
  const make = async (content: string, kept?: object) => (await (await page.request.post(`/api/workspaces/${tenant}/social/drafts`, { headers: { origin }, data: { type: "post", content, media: [], connectionIds: [connection], variants: {}, ...(kept ? { kept } : {}) } })).json()).draft.id as string;
  const plain = await make("No time yet.");
  const timed = await make("Saturday post.", { when: { scheduledFor: new Date(Date.now() + 3 * 86_400_000).toISOString(), timezone: "UTC" } });
  await page.goto(`${compose}?draft=${timed}`);
  await expect(page.getByTestId("when-row")).not.toContainText("Choose a time");
  await expect(page.getByTestId("save-state")).toHaveText("Saved");
  await page.getByTestId("composer-header").getByRole("button", { name: /^Drafts/ }).click();
  await page.locator(`a[href$="draft=${plain}"]`).click();
  await expect(page.getByLabel("Post text")).toHaveValue("No time yet.");
  await expect(page.getByTestId("when-row")).toContainText("Choose a time");
  await expect(page.getByTestId("save-state")).toHaveText("Saved");
  // Scheduling asks: the other draft's time is not there to be used.
  await page.getByTestId("composer-header").getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByTestId("phone-schedule-sheet")).toBeVisible();
  expect((await (await page.request.get(`/api/workspaces/${tenant}/social/drafts/${plain}`)).json()).draft).toMatchObject({ status: "draft", destinations: [] });
});
