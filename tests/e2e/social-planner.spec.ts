// The planner as drawn: a week strip and cards on a phone, a week grid on a computer, approving and declining in place. Fake provider and synthetic data
// only; nothing is sent. Pictures for review only with PLANNER_SHOTS set.
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { addDays, format, startOfWeek } from "date-fns";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce", timezoneId: "UTC" });
const releaseAfter = releaseSocialConnectionsAfterEach();
const shots = process.env.PLANNER_SHOTS;
const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#ffd8a8"/><circle cx="150" cy="60" r="28" fill="#fff4e6"/><path d="M0 150 Q70 100 200 140 V200 H0Z" fill="#20c997"/></svg>')}`;

async function check(page: Page, name: string, width: number) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); // the theme is chosen when the page loads
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${scheme} overflow`).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("planner: cards with real network marks, approve and decline in place, week and list", async ({ page }) => {
  test.setTimeout(600_000);
  if (shots) await mkdir(shots, { recursive: true });
  const email = await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`;
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  const fileId = randomUUID();
  await admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata) values ($1,$2,$3,$4,'church.jpg','image/jpeg',1000,$5,'ready',true,$6)`,
    [fileId, tenant, owner, `workspaces/${tenant}/files/${fileId}`, "a".repeat(64), JSON.stringify({ width: 1080, height: 1080 })]);
  await admin.end();
  await page.route(`**/api/workspaces/${tenant}/files/*/download`, (route) => route.fulfill({ json: { url: picture } }));

  const connect = async (platform: string) => (await (await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` } })).json()).connection.id as string;
  const facebook = await connect("facebook"), instagram = await connect("instagram");
  // Next week, so every time is in the future and the week is the same on any day this runs.
  const monday = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), 7);
  const at = (day: number, time: string) => `${format(addDays(monday, day), "yyyy-MM-dd")}T${time}:00.000Z`;
  const post = async (content: string, connectionIds: string[], when: string, media = false) => {
    const created = await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, media: media ? [{ fileId }] : [], connectionIds, variants: {} } })).json();
    const done = await page.request.patch(`${api}/drafts/${created.draft.id}`, { headers: { origin }, data: { action: "schedule", version: created.draft.version, target: { kind: "time", scheduledFor: when, timezone: "UTC" } } });
    expect(done.status(), await done.text()).toBe(200);
    return created.draft.id as string;
  };
  await post("Christmas Eve service tomorrow at 18:00.", [facebook, instagram], at(0, "09:00"), true);
  const waiting = await post("Thank you to everyone who packed food boxes.", [instagram], at(0, "17:00"), true);
  await post("Prayer night photos are up.", [facebook], at(1, "10:00"));
  const second = await post("Choir practice moves to Thursday.", [facebook], at(2, "11:00"));
  const settings = await page.request.put(`${api}/approvals/settings`, { headers: { origin }, data: { mode: "required", selfApproval: "always", version: 0 } });
  expect(settings.status(), await settings.text()).toBe(200);
  for (const draftId of [waiting, second]) expect((await page.request.post(`${api}/approvals`, { headers: { origin }, data: { draftId } })).status()).toBe(201);

  const week = `/workspaces/${tenant}/social/planner?view=calendar&mode=week&week=${format(monday, "yyyy-MM-dd")}`;

  // Phone: the week strip, the day's cards with both networks on one card, the picture, and Approve where it waits.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(week);
  const phone = page.getByTestId("planner-phone");
  await expect(phone.getByTestId("planner-card")).toHaveCount(2);
  const first = phone.getByTestId("planner-card").first();
  await expect(first.locator("[data-platform-logo][data-colored='true']")).toHaveCount(2);
  await expect(first.locator("img")).toBeVisible();
  const held = phone.getByTestId("planner-card").nth(1);
  await expect(held).toContainText("Waiting for you");
  await check(page, "planner-phone", 390);
  const write = (await page.getByTestId("planner-write").boundingBox())!;
  expect([Math.round(write.width), Math.round(write.height)]).toEqual([56, 56]);
  await held.getByRole("button", { name: "Approve" }).click();
  await expect(held).toContainText("Scheduled");
  await expect(held.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(phone.getByRole("link", { name: /Write for/ })).toBeVisible();
  // A card opens the post.
  await first.getByRole("button").first().click();
  await expect(page.getByTestId("post-dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // Computer: the week grid, the count of what waits, declining with a reason, and the list view.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(week);
  await expect(page.getByTestId("planner-header")).toBeVisible();
  await expect(page.getByTestId("draft-count")).toHaveText("0");
  await expect(page.getByRole("button", { name: /Facebook, Instagram, Scheduled, Christmas Eve/ })).toBeVisible();
  await check(page, "planner-desktop", 1440);
  await page.getByRole("button", { name: "Waiting for you 1" }).click();
  const sheet = page.getByTestId("waiting-sheet");
  await sheet.getByRole("button", { name: "Decline" }).click();
  await page.getByRole("dialog").last().getByRole("textbox").fill("Please add the new time.");
  await page.getByRole("dialog").last().getByRole("button", { name: "Decline" }).click();
  await expect(page.getByRole("button", { name: /Waiting for you/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Month" }).click();
  await expect(page).toHaveURL(/mode=month/);
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.getByTestId("queue-list")).toBeVisible();
});
