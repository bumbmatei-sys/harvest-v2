import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Help as in the approved drawings: report a problem with a picture, follow it, hear back, suggest, read the news and the known issues. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const content = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true }).locator("[data-settings-content]");

async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    await settleForAxe(page);
    const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
    expect.soft(found.map((v) => `${name} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
    if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/${name}-${page.viewportSize()!.width}-${scheme}.png`, animations: "disabled" }); }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("report a problem, hear back, and read what is new and known", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const at = (screen: string) => page.goto(`/workspaces/${tenant}/crm/people?settings=${screen}`);
  await at("help");
  await expect(content(page).getByRole("heading", { name: "Tell us" })).toBeVisible({ timeout: 180_000 });
  await look(page, "home");

  await content(page).getByRole("button", { name: "Report a problem" }).click();
  const form = page.locator('[data-help-form="problem"]');
  await form.getByRole("textbox", { name: "What went wrong?" }).fill("I tapped Save on a new event and the picture disappeared. The rest was saved.");
  await form.locator("[data-help-file]").setInputFiles({ name: "screen.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 390, height: 640 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#dbe4ff"; c.fillRect(0, 0, 390, 640); c.fillStyle = "#4a5a8a"; c.fillRect(30, 90, 330, 160);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await expect(form.locator("[data-help-picture]")).toHaveCount(1);
  await look(page, "report");
  await form.locator("[data-help-details]").click();
  const details = page.locator("[data-help-details-panel]");
  await expect(details).toContainText("Phone, ");
  await expect(details).not.toContainText(tenant);
  await look(page, "details");
  await page.keyboard.press("Escape");
  // The connection drops on the picture: it is said and the button comes back. Words changed then follow as a message, and only the picture is tried again.
  await page.route("**/api/help/reports/*/pictures", (route) => route.abort());
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form.getByRole("alert")).toContainText("but a picture did not", { timeout: 120_000 });
  await expect(form.getByRole("button", { name: "Send" })).toBeEnabled();
  await page.unroute("**/api/help/reports/*/pictures");
  await form.getByRole("textbox", { name: "What went wrong?" }).fill("It happens with large pictures.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("[data-help-sent]")).toBeVisible({ timeout: 120_000 });
  await look(page, "sent");

  // Harvest answers; a known issue and two pieces of news are published.
  const [report] = (await (await page.request.get("/api/help/reports")).json()) as { id: string }[];
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const sender = (await admin.query("select user_id from help_reports where id=$1", [report.id])).rows[0].user_id;
  await admin.query("insert into help_messages(report_id, from_staff, author_id, body) values ($1, true, $2, 'We found it. For now, a smaller picture works.')", [report.id, sender]);
  await admin.query("update help_reports set state='working' where id=$1", [report.id]);
  await admin.query("insert into help_notices(user_id, report_id, kind) values ($1, $2, 'answer')", [sender, report.id]);
  await admin.query("insert into help_issues(title, body, state, published_at) values ('Large pictures are lost on a new event', 'Until it is fixed, use a picture under 10 MB.', 'working', now()), ('Reminder came twice', '', 'fixed', now())");
  await admin.query("insert into help_news(title, body, picture, published_at) values ('Read without internet', 'Save a book from your Library and open it anywhere.', 'helpOffline', now()), ('Reminders come once', '', null, now())");
  await admin.end();

  await at("help");
  await expect(content(page).getByRole("button", { name: /Your reports/ })).toContainText("1 update", { timeout: 60_000 });
  await content(page).getByRole("button", { name: /Your reports/ }).click();
  await expect(content(page).locator("[data-help-report]")).toContainText("Working on it", { timeout: 120_000 });
  await look(page, "reports");
  await content(page).locator("[data-help-report]").click();
  const view = page.locator("[data-help-view]");
  await expect(view.locator("[data-help-answer]")).toContainText("a smaller picture works", { timeout: 120_000 });
  await expect(view.locator("img[src*=\"/api/help/pictures/\"]")).toHaveCount(1);
  await expect.poll(() => view.locator("img[src*=\"/api/help/pictures/\"]").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await view.getByRole("textbox", { name: "Write a message" }).fill("Thank you, it works with a smaller one.");
  await view.getByRole("button", { name: "Send" }).click();
  await expect(view.getByText("Thank you, it works with a smaller one.")).toBeVisible();
  await look(page, "one");

  await at("help/idea");
  const idea = page.locator('[data-help-form="idea"]');
  await idea.getByRole("textbox", { name: "What would make Harvest better for you?" }).fill("Let me copy last week's service.");
  await idea.getByRole("button", { name: "Services" }).click();
  await look(page, "idea");

  await at("help/news");
  await expect(content(page).getByText("Read without internet")).toBeVisible({ timeout: 120_000 });
  await look(page, "news");
  await at("help/issues");
  const issue = content(page).locator("[data-help-issue]");
  await issue.getByRole("button", { name: "This happens to me too" }).click();
  await expect(issue.getByRole("button", { name: "This happens to me too" })).toHaveAttribute("aria-pressed", "true");
  await look(page, "known");

  // On a computer: the same screens inside the Settings window.
  await page.setViewportSize({ width: 1440, height: 900 });
  await at("help");
  await expect(content(page).getByRole("heading", { name: "Tell us" })).toBeVisible({ timeout: 120_000 });
  await look(page, "home");
  await at(`help/reports/${report.id}`);
  await expect(page.locator("[data-help-view]")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("dialog", { name: "Settings", exact: true }).getByText("Your report", { exact: true }).first()).toBeVisible();
  // Writing stays at the foot of the window.
  await expect(page.getByRole("textbox", { name: "Write a message" })).toBeInViewport({ ratio: 1 });
  await look(page, "one");

  // Harvest staff: the list counts ministries and names nobody; the sender stands in the opened report.
  const staff = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await staff.connect();
  await staff.query("insert into platform_staff(user_id, role, granted_by) values ($1, 'admin', 'test')", [sender]);
  // Their session counts as having passed the second check; setting it up is harvest-team.spec.ts.
  await staff.query("select set_config('app.platform_staff', 'on', false)");
  await staff.query("insert into platform_second_checks(session_id, user_id, method) select id, user_id, 'setup' from sessions where user_id = $1", [sender]);
  await staff.end();
  // More reports, so the list is as in the drawing: an idea, someone who is stuck, something small.
  const more = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await more.connect();
  for (const [kind, body, weight, screen, hours] of [["problem", "Can't open the team list", "stuck", "Volunteers", 1], ["idea", "Copy last week's service", null, "Services", 2], ["problem", "Labels are hard to find", "little", "Inbox", 3]] as const)
  {
    const { rows: [added] } = await more.query("insert into help_reports(user_id, client_key, kind, body, weight, details) values ($1, gen_random_uuid(), $2, $3, $4, $5) returning id", [sender, kind, body, weight, JSON.stringify({ screen, version: "1.0", device: "Phone", browser: "Safari" })]);
    await more.query("update help_reports set created_at = now() - make_interval(hours => $2), last_message_at = now() - make_interval(hours => $2) where id = $1", [added.id, hours]);
  }
  await more.end();
  await page.goto("/platform/help");
  const row = page.locator("[data-staff-report]").filter({ hasText: "I tapped Save" });
  await expect(row).toContainText("1 ministry", { timeout: 180_000 });
  await expect(page.locator("[data-staff-report]")).toHaveCount(4);
  await look(page, "staff-list");
  await row.click();
  const open = page.locator("[data-staff-open]");
  await expect(open).toContainText("What they wrote", { timeout: 120_000 });
  await expect(open).toContainText("It happens with large pictures.");
  await expect(open.locator("img")).toHaveCount(1);
  await expect.poll(() => open.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(row).toHaveAttribute("aria-current", "true");
  await open.getByRole("textbox", { name: "Answer them" }).fill("Fixed in the next version.");
  await open.getByRole("button", { name: "Send answer" }).click();
  await expect(open.getByText("Fixed in the next version.")).toBeVisible();
  // The report scrolls by itself: the list stays on the screen beside it.
  // The answer and its buttons stay at the foot of the card; only what is above scrolls, and the list stays.
  await expect(open.getByRole("button", { name: "Send answer" })).toBeInViewport({ ratio: 1 });
  await expect(open.getByRole("textbox", { name: "Answer them" })).toBeInViewport({ ratio: 1 });
  await open.locator("[data-staff-scroll]").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(row).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("heading", { name: "Problems and ideas" })).toBeInViewport({ ratio: 1 });
  await open.locator("[data-staff-scroll]").evaluate((el) => { el.scrollTop = 0; });
  // Another report while an answer is half written: asked first; the same report again keeps the words.
  const another = page.locator("[data-staff-report]").filter({ hasText: "Labels are hard to find" }), half = open.getByRole("textbox", { name: "Answer them" }), ask = page.getByRole("alertdialog");
  // Empty first: the words just sent stay in the field until their answer is in.
  await expect(half).toHaveValue("");
  await half.fill("Half a desk answer");
  await row.click();
  await expect(half).toHaveValue("Half a desk answer");
  await another.click();
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(half).toHaveValue("Half a desk answer");
  await expect(open).toContainText("It happens with large pictures.");
  await another.click();
  await ask.getByRole("button", { name: "Leave" }).click();
  await expect(another).toHaveAttribute("aria-current", "true");
  await expect(open.getByRole("textbox", { name: "Answer them" })).toHaveValue("");
  await row.click();
  await expect(open).toContainText("It happens with large pictures.");
  // Words written while a reply is on its way stay when it arrives.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/platform\/help\/reports\/[^/]+$/, async (route) => { if (route.request().method() === "POST") await held; await route.continue(); });
  await half.fill("And one more thing.");
  await open.getByRole("button", { name: "Send answer" }).click();
  await half.fill("Written while it was sending");
  const answered = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/api/platform/help/reports/"));
  release();
  await answered;
  await expect(open.locator('[data-slot="bubble-content"]').filter({ hasText: "And one more thing." })).toBeVisible();
  await expect(half).toHaveValue("Written while it was sending");
  await half.fill("");
  // A confirmation that arrives late belongs to its own report: it does not come back, and nothing typed elsewhere goes to it.
  release = () => {};
  const late = new Promise<void>((resolve) => { release = resolve; });
  await page.unroute(/\/api\/platform\/help\/reports\/[^/]+$/);
  const posted: string[] = [];
  await page.route(/\/api\/platform\/help\/reports\/[^/]+$/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posted.push(route.request().url());
    if (posted.length === 1) await late;
    await route.continue();
  });
  await half.fill("Meant for the first report.");
  await open.getByRole("button", { name: "Send answer" }).click();
  await another.click();
  await ask.getByRole("button", { name: "Leave" }).click();
  await expect(open).not.toContainText("It happens with large pictures.");
  await half.fill("Meant for the labels report.");
  const first = page.waitForResponse((response) => response.request().method() === "POST" && response.url() === posted[0]);
  release();
  await first;
  await expect(another).toHaveAttribute("aria-current", "true");
  await expect(open).not.toContainText("It happens with large pictures.");
  await expect(half).toHaveValue("Meant for the labels report.");
  await open.getByRole("button", { name: "Send answer" }).click();
  await expect(open.locator('[data-slot="bubble-content"]').filter({ hasText: "Meant for the labels report." })).toBeVisible();
  expect(posted[1]).not.toBe(posted[0]);
  await page.unroute(/\/api\/platform\/help\/reports\/[^/]+$/);
  await row.click();
  await expect(open).toContainText("It happens with large pictures.");
  await expect(open).not.toContainText("Meant for the labels report.");
  await look(page, "staff-report");
  // Narrower, the report takes the list's place.
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(row).toBeHidden();
  await expect(open.getByRole("button", { name: "Send answer" })).toBeInViewport({ ratio: 1 });
  await look(page, "staff-report");
  await page.getByRole("button", { name: "Back to the list" }).click();
  await look(page, "staff-list");
  await row.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await look(page, "staff-report");
  // On a phone the header's Back closes the report, and asks first while the answer has words.
  await expect(page.getByRole("button", { name: "Back to the list" })).toBeHidden();
  const words = open.getByRole("textbox", { name: "Answer them" }), back = page.getByRole("button", { name: "Back", exact: true });
  await words.fill("Half an answer");
  await back.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Stay" }).click();
  await expect(words).toHaveValue("Half an answer");
  await back.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click();
  await expect(open).toBeHidden();
  await expect(page).toHaveURL(/\/platform\/help$/);
  await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Fixed", exact: true }).click();
  await look(page, "staff-empty");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("link", { name: "What's new" }).click();
  await expect(page.locator('[data-staff-published="news"]')).toContainText("Read without internet", { timeout: 180_000 });
  await page.getByRole("button", { name: "Add to What's new" }).click();
  const draft = page.locator("[data-staff-draft]");
  await draft.getByRole("textbox", { name: "Title" }).fill("Bible search finds more");
  await draft.getByRole("switch").click();
  await look(page, "staff-write");
  await draft.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-staff-published="news"]')).toContainText("Bible search finds more");
  await look(page, "staff-news");
  await page.getByRole("link", { name: "Known issues" }).click();
  await expect(page.locator('[data-staff-published="issue"]')).toContainText("Reminder came twice", { timeout: 180_000 });
  await look(page, "staff-issues");
  await page.setViewportSize({ width: 390, height: 844 });
  await look(page, "staff-issues");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("link", { name: /Problems and ideas/ })).toBeVisible({ timeout: 180_000 });
  await look(page, "staff-menu");
  // The other staff pages stand beside the same menu, as they were.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/platform/communities");
  await expect(page.getByRole("navigation", { name: "Harvest team pages" }).getByRole("link", { name: "Reports", exact: true })).toHaveAttribute("aria-current", "page", { timeout: 180_000 });
  await look(page, "staff-other");
});

// An iPhone's browser may not write WebP: it hands back a PNG instead. The picture still goes, as a JPEG.
test("a browser that cannot write WebP still sends a picture with a report", async ({ page }) => {
  test.setTimeout(600_000);
  await page.addInitScript(() => {
    const write = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) { write.call(this, done, type === "image/webp" ? "image/png" : type, quality); };
  });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Chapel", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people?settings=help/report`);
  const form = page.locator('[data-help-form="problem"]');
  await form.getByRole("textbox", { name: "What went wrong?" }).fill("The picture is from a phone.");
  await form.locator("[data-help-file]").setInputFiles({ name: "screen.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 390, height: 640 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#dbe4ff"; c.fillRect(0, 0, 390, 640);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await expect(form.locator("[data-help-picture]")).toHaveCount(1, { timeout: 120_000 });
  const sent = page.waitForRequest((request) => request.url().endsWith("/pictures") && request.method() === "POST");
  await form.getByRole("button", { name: "Send" }).click();
  expect((await sent).headers()["content-type"]).toBe("image/jpeg");
  await expect(page.locator("[data-help-sent]")).toBeVisible({ timeout: 120_000 });
});
