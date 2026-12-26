import { defaultBrand } from "../../src/lib/email/blocks";
import { templateDocument } from "../../src/lib/email/templates";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { kitScale, kitShots } from "./helpers/kit-shots";

const expect = baseExpect.configure({ timeout: 30000 });
// Newsletter Review step: summary, blocking checklist, test result, schedule in the ministry's time zone, change time, cancel, duplicate.
// Sending is off throughout: scheduling queues the email and nothing reaches a provider.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", timezoneId: "UTC", deviceScaleFactor: kitScale });
const evidence = "docs/screenshots/newsletter-review";
const sizes = [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const;
const zone = "America/Chicago";

async function shoot(page: Page, name: string, prepare?: () => Promise<void>) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await prepare?.();
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
}
/** Picks a `YYYY-MM-DDTHH:mm` value on a schedule picker: the day on its calendar (moving to next month when needed), then the time. */
async function pick(page: Page, id: string, timeLabel: string, local: string) {
  const picker = page.locator(`[data-schedule-picker="${id}"]`);
  const day = picker.locator(`[data-day="${local.slice(0, 10)}"]:not([disabled])`);
  if (!(await day.count())) await picker.getByRole("button", { name: "Go to next month" }).click();
  await day.first().click();
  await picker.getByLabel(timeLabel, { exact: true }).fill(local.slice(11));
}
/** Tomorrow at a wall-clock time in the ministry's zone, as a datetime-local value. */
function tomorrowAt(time: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 86_400_000));
  return `${day}T${time}`;
}

/** A ministry that can send: a synthetic sender, a mailing address and one consented subscriber on the "Weekly list". */
async function ready(page: Page, mailDomain = "review.example.test") {
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, timeout: 120_000, data: { name: "Grace Community Church", audience: "church", timeZone: zone } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter`;
  type ApiResult = { id: string; identity: { id: string; version: number } };
  const ok = async (response: Awaited<ReturnType<Page["request"]["post"]>>): Promise<ApiResult> => { expect(response.status(), await response.text()).toBeLessThan(300); return await response.json() as ApiResult; };

  // Synthetic sender: a test domain, a from and a reply-to address confirmed with the test code, and a mailing address.
  const domain = await ok(await page.request.post(`${api}/sender-domains`, { headers, timeout: 120_000, data: { domain: mailDomain } }));
  await ok(await page.request.post(`${api}/sender-domains/${domain.id}/verify`, { headers, timeout: 120_000, data: {} }));
  for (const [address, purpose] of [[`hello@${mailDomain}`, "sender"], [`replies@${mailDomain}`, "reply-to"]] as const) {
    const created = await ok(await page.request.post(`${api}/sender-identities`, { headers, timeout: 120_000, data: { address, purpose } }));
    const id = created.identity.id as string;
    const { code } = await (await page.request.get(`${api}/sender-identities/${id}/test-code`, { timeout: 120_000 })).json();
    await ok(await page.request.patch(`${api}/sender-identities/${id}`, { headers, timeout: 120_000, data: { version: created.identity.version, action: "confirm", code } }));
  }
  await ok(await page.request.put(`${api}/mailing-address`, { headers, timeout: 120_000, data: { address: "100 Main Street, Springfield" } }));
  // One consented subscriber on one list.
  const audience = (await ok(await page.request.post(`${api}/audiences`, { headers, timeout: 120_000, data: { name: "Everyone" } }))).id as string;
  const list = (await ok(await page.request.post(`${api}/lists`, { headers, timeout: 120_000, data: { audienceId: audience, name: "Weekly list" } }))).id as string;
  const person = (await ok(await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, timeout: 120_000, data: { name: "Synthetic Ana Costa", email: "ana@example.test" } }))).id as string;
  await ok(await page.request.post(`/api/workspaces/${tenant}/contacts/${person}/consents`, { headers, timeout: 120_000, data: { purpose: "newsletter", channel: "email", status: "granted", noticeVersion: "notice-v1", source: "Synthetic newsletter granted", evidence: "Synthetic evidence" } }));
  const subscriber = (await ok(await page.request.post(`${api}/subscribers`, { headers, timeout: 120_000, data: { contactId: person } }))).id as string;
  await ok(await page.request.put(`${api}/lists/${list}/subscribers/${subscriber}`, { headers, timeout: 120_000, data: { state: "subscribed", version: 0 } }));

  return { tenant, api, headers, ok, list };
}

test("newsletter review: checklist, schedule, change time and cancel with sending off", async ({ page }) => {
  test.setTimeout(600000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  const { tenant, api, headers, ok } = await ready(page);

  // A campaign from a template; its buttons get links so only the scheduling choices are left.
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await page.locator('section [data-template="weekly-update"]').getByRole("button", { name: "Use Weekly update" }).click();
  await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/);
  const campaignId = page.url().split("/").at(-1)!;
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  const current = await (await page.request.get(`${api}/campaigns/${campaignId}`, { timeout: 120_000 })).json();
  const doc = current.content as { brand: Record<string, unknown>; blocks: Record<string, unknown>[] };
  doc.brand.address = "100 Main Street, Springfield";
  for (const block of doc.blocks) {
    if ("buttonUrl" in block) block.buttonUrl = "https://example.test/more";
    if (Array.isArray(block.links)) block.links = (block.links as { label: string }[]).map((link) => ({ ...link, url: "https://example.test/social" }));
  }
  await ok(await page.request.patch(`${api}/campaigns/${campaignId}`, { headers, timeout: 120_000, data: { name: current.name, subject: current.subject, preheader: "This week at Grace",
    senderId: null, replyToId: null, selection: { listIds: [], segmentIds: [] }, content: doc, version: current.version } }));
  await page.reload();

  // Audience, addresses and a time in the ministry's zone, each in its drawer.
  await page.locator('[data-editor-row="audience"]').click();
  await page.getByRole("checkbox", { name: "Weekly list" }).check();
  await expect(page.locator("[data-recipient-count]")).toContainText("1 of 1 people will receive it.");
  // Past the 5,000 a newsletter can take, the screen says why (the answer the server gives, played back here).
  await page.route("**/newsletter/recipient-estimate", (route) => route.fulfill({ status: 409, json: { error: "This record changed. Reload and try again.", details: { code: "SELECTION_LIMIT" } } }));
  await page.getByRole("checkbox", { name: "Weekly list" }).uncheck();
  await page.getByRole("checkbox", { name: "Weekly list" }).check();
  await expect(page.locator("[data-recipient-count]")).toContainText("More than 5,000 people: choose a smaller list or group.");
  await page.unroute("**/newsletter/recipient-estimate");
  await page.getByRole("checkbox", { name: "Weekly list" }).uncheck();
  await page.getByRole("checkbox", { name: "Weekly list" }).check();
  await expect(page.locator("[data-recipient-count]")).toContainText("1 of 1 people will receive it.");
  await page.keyboard.press("Escape");
  await page.locator('[data-editor-row="mail"]').click();
  await page.locator("#nl-senderId").selectOption({ label: "hello@review.example.test" });
  await page.locator("#nl-replyToId").selectOption({ label: "replies@review.example.test" });
  await page.keyboard.press("Escape");
  await page.locator('[data-editor-row="when"]').click();
  await expect(page.locator("[data-time-zone]")).toContainText(zone);
  await pick(page, "nl-at", "Time", tomorrowAt("09:00"));
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  await page.locator("[data-next]").click();

  // Next: nothing is missing, the button names the people the server counted, and a test goes to the test inbox.
  await expect(page.locator("[data-sending-off]")).toContainText("Sending is off, so nobody receives it yet.");
  await expect(page.locator("[data-missing]")).toHaveCount(0);
  await expect(page.locator('[data-editor-row="send-audience"]')).toContainText("Weekly list");
  await expect(page.locator('[data-editor-row="send-audience"]')).toContainText("1 person said yes to emails");
  await expect(page.locator('[data-editor-row="send-when"]')).toContainText("9:00 AM");
  await expect(page.locator("[data-schedule-button]")).toHaveText("Schedule for 1 person");
  await page.locator('[data-editor-row="send-test"]').click();
  await expect(page.locator('[data-editor-row="send-test"]')).toContainText("Test sent to the test inbox");
  const drawer = async () => { if (!(await page.locator("[data-send-panel=send]").count())) await page.locator("[data-next]").click(); await expect(page.locator("[data-send-panel=send]")).toBeVisible(); };
  await shoot(page, "ready", drawer);
  await kitShots(page, "review-step");

  // Schedule: the server review is confirmed in a dialog, then the email is queued, not sent.
  await page.locator("[data-schedule-button]").click();
  const confirm = page.getByRole("alertdialog", { name: "Schedule for 1 person?" });
  await expect(confirm).toContainText("1 of 1 people");
  await expect(confirm).toContainText("Sending is off, so nobody receives it yet.");
  await confirm.getByRole("button", { name: "Schedule" }).click();
  await expect(page.locator('[data-dispatch-state="scheduled"]')).toBeVisible();
  await expect(page.locator('[data-scheduled="time"]')).toHaveText("9:00 AM");
  await expect(page.locator('[data-scheduled="zone"]')).toHaveText(zone);
  // A scheduled email is fixed: neither the keyboard nor the phone menu can undo or redo it.
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator('[data-editor-row="audience"]')).toContainText("Weekly list");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "More options" }).click();
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  for (const name of ["Undo", "Redo"]) await expect(page.getByRole("menuitem", { name })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
  const scheduled = await (await page.request.get(`${api}/campaigns/${campaignId}`, { timeout: 120_000 })).json();
  expect(scheduled).toMatchObject({ state: "scheduled", timezone: zone });
  // A scheduled email is frozen: the status stands above the email, which says why it cannot change.
  await page.reload();
  await expect(page.locator('[data-dispatch-state="scheduled"]')).toBeVisible();
  await expect(page.locator("[data-locked]")).toContainText("Cancel the schedule to make changes.");
  await expect(page.locator("[data-next]")).toHaveCount(0);
  await shoot(page, "scheduled");
  await kitShots(page, "review-scheduled");

  // Change the time, then cancel.
  await page.getByRole("button", { name: "Change time" }).click();
  await pick(page, "nl-new-at", "New time", tomorrowAt("18:30"));
  await page.getByRole("button", { name: "Save new time" }).click();
  await expect(page.locator('[data-scheduled="time"]')).toHaveText("6:30 PM");
  expect((await (await page.request.get(`${api}/campaigns/${campaignId}`, { timeout: 120_000 })).json()).version).toBe(scheduled.version + 1);
  await page.getByRole("button", { name: "Cancel sending" }).click();
  await page.getByRole("alertdialog", { name: "Cancel this schedule?" }).getByRole("button", { name: "Cancel sending" }).click();
  await expect(page.locator('[data-dispatch-state="cancelled"]')).toBeVisible();
  await shoot(page, "cancelled");
  await page.getByRole("button", { name: "Duplicate as a new draft" }).click();
  await expect(page).not.toHaveURL(new RegExp(campaignId));
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  expect(errors).toEqual([]);
});

for (const [what, address, writes] of [["that nothing is filled into", "100 Main Street, Springfield", 0], ["written before the ministry had an address", "", 1]] as const) {
  test(`a finished draft ${what} is opened and scheduled`, async ({ page }) => {
    test.setTimeout(400_000);
    const { tenant, api, headers, ok, list } = await ready(page, `ready-${writes}.example.test`);
    const senders = (await (await page.request.get(`${api}/sender-setup`)).json()) as { identities: { id: string; purpose: string }[] };
    const identity = (purpose: string) => senders.identities.find((item) => item.purpose === purpose)!.id;
    const content = templateDocument("weekly-update", { ...defaultBrand, address });
    for (const block of content.blocks) {
      if ("buttonUrl" in block) block.buttonUrl = "https://example.test/more";
      if (block.type === "social") block.links = block.links.map((link) => ({ ...link, url: "https://example.test/social" }));
    }
    const id = (await ok(await page.request.post(`${api}/campaigns`, { headers, timeout: 120_000, data: { name: "Ready letter", subject: "Ready letter", preheader: null, selection: { listIds: [list], segmentIds: [] }, content } }))).id;
    const stored = async () => (await (await page.request.get(`${api}/campaigns/${id}`)).json()) as { version: number; state: string; name: string; subject: string; content: unknown };
    const current = await stored();
    await ok(await page.request.patch(`${api}/campaigns/${id}`, { headers, timeout: 120_000, data: { name: current.name, subject: current.subject, preheader: "This week at Grace", senderId: identity("sender"), replyToId: identity("reply-to"),
      selection: { listIds: [list], segmentIds: [] }, content, version: current.version } }));
    let patches = 0;
    page.on("request", (request) => { if (request.method() === "PATCH" && request.url().endsWith(id)) patches++; });
    await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await page.locator("[data-next]").click();
    await page.locator('[data-editor-row="send-when"]').click();
    await pick(page, "nl-at", "Time", tomorrowAt("09:00"));
    await page.keyboard.press("Escape");
    await page.locator("[data-schedule-button]").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Schedule" }).click();
    await expect(page.locator('[data-dispatch-state="scheduled"]')).toBeVisible();
    await expect(page.locator("[data-review-error]")).toHaveCount(0);
    expect(patches).toBe(writes);

    // A day past its time it will not go: one message, one button for a new time, and the email keeps its width at 1024px.
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try {
      await admin.query(`begin; set local session_replication_role=replica;
        update public.newsletter_campaigns set scheduled_at=now()-interval '25 hours' where id='${id}'; commit`);
    } finally { await admin.end(); }
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.reload();
    await expect(page.locator("[data-dispatch-state]")).toContainText("Not sent");
    await expect(page.getByText(/will not go/)).toHaveCount(1);
    await expect(page.locator("[data-locked]")).toHaveCount(0);
    expect((await page.locator("[data-email-canvas]").boundingBox())!.width).toBeGreaterThan(400);
    await page.locator("[data-change-missed]").click();
    await expect(page.locator("[data-change-time]")).toBeVisible();
  });
}
