import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// HC-18 church referral screens (10 Dec 2026): two linked synthetic ministries. B's owner chooses the referral contacts in Settings; A sends a referral
// with in-person consent from Connect > Referrals; B's liaison opens it, accepts and adds the person to B's CRM; a declined referral can no longer be
// opened by B; A withdraws a pending referral; B reports spam; both lists and the detail name the other church (its published public name, or
// "Unnamed church" when it has none); a viewer gets a not-found page and 404 routes. 1440 and 390, light and dark, with axe,
// sideways-scroll and 44px checks. Synthetic data only (@example.invalid and 555-01xx); nothing is sent. Screenshots go to CHURCH_REFERRAL_SHOTS.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.CHURCH_REFERRAL_SHOTS ?? "test-results/church-referral-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const headers = { origin };
const email = (who: string) => `referral-${who}-${randomUUID()}@example.invalid`;
const today = () => new Date().toISOString().slice(0, 10);

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean, scope = "main") {
  // The server draws the lists as tables; a phone turns them into cards once the page is live. Audit what the person ends up with.
  if (phone) await expect(page.locator('[data-slot="data-table-results"][data-layout="table"]')).toHaveCount(0);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
async function owner(page: Page, who: string, ministry: string) {
  await signIn(page, email(who));
  expect((await page.request.put("/api/account/profile", { headers, data: { name: `${ministry} Owner`, locale: null, cityRegion: null } })).ok()).toBe(true);
  return (await (await page.request.post("/api/workspaces", { headers, data: { name: ministry, audience: "church" } })).json()).tenantId as string;
}
async function publish(page: Page, tenant: string, name: string) {
  const response = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: {
    version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Main", address1: "1 Example Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }],
  } });
  expect(response.ok(), await response.text()).toBe(true);
}
async function context(browser: Browser, width = 1440, height = 900) {
  return (await browser.newContext({ baseURL: origin, viewport: { width, height }, reducedMotion: "reduce" })).newPage();
}
async function toast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
}
/** A referral sent through the routes (the screens' own requests), for the decline, withdraw and spam paths. */
async function sendByRoute(page: Page, from: string, to: string, firstName: string) {
  const invited = await (await page.request.post(`/api/workspaces/${from}/church-referrals`, { headers, data: { receivingTenant: to } })).json();
  const response = await page.request.post("/api/church-referrals", { headers, data: { action: "submit", input: {
    invite: invited.invite, payload: { firstName, contact: { kind: "phone", value: "+1 202 555 0142" } },
    consent: { method: "verbal", inPerson: true, date: today(), agreed: true, age16OrOlder: true, version: invited.notice.version, locale: invited.notice.locale,
      sendingName: invited.sendingName, receivingName: invited.receivingName, receivingTenant: invited.receivingTenant, fields: ["firstName", "phone"] },
  } } });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { referral: { id: string } }).referral.id;
}
const reference = (id: string) => `Referral ${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

test("church referrals: liaisons, in-person consent, accept and add to CRM, decline, withdraw, spam, not-found for non-staff; 1440 and 390, light and dark", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  const admin = await discoverAdmin();
  try {
    const a = await owner(page, "a", "Grace Fellowship");
    const bPage = await context(browser);
    bPage.on("pageerror", (error) => errors.push(`${bPage.url()} ${error.message.slice(0, 60)}`));
    const b = await owner(bPage, "b", "Hope Chapel");
    const grace = `Grace Fellowship ${a.slice(0, 6)}`, hope = `Hope Chapel ${b.slice(0, 6)}`;
    const baseA = `/workspaces/${a}`, baseB = `/workspaces/${b}`;
    // Both public names published; B listed and verified (staff verification is an ops step, done on the privileged connection); A and B linked.
    await publish(page, a, grace);
    await publish(bPage, b, hope);
    expect((await bPage.request.put(`/api/workspaces/${b}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
    await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [b]);
    const link = await (await page.request.post(`/api/workspaces/${a}/church-network`, { headers, data: { childId: b } })).json() as { id: string };
    expect((await bPage.request.patch(`/api/workspaces/${b}/church-network/${link.id}`, { headers, data: { accept: true } })).ok()).toBe(true);
    // No liaison yet: B is not a destination.
    expect(((await (await page.request.get(`/api/workspaces/${a}/church-referrals?view=destinations`)).json()) as { items: unknown[] }).items).toEqual([]);

    // ---- B (1440): Settings > Referrals: choose the owner as the referral contact --------------------------------------------------------------------
    await bPage.goto(`${baseB}/crm/people?settings=referrals`);
    const settingsB = bPage.getByRole("dialog", { name: "Settings", exact: true });
    await expect(settingsB.getByRole("button", { name: "Referrals", exact: true }).first()).toHaveAttribute("aria-current", "page");
    const liaisons = bPage.locator("[data-referral-liaisons-panel]");
    await expect(liaisons.locator("[data-liaison-summary]")).toContainText("No contacts");
    await audit(bPage, "liaisons-1440-empty", false, "[data-settings-dialog]");
    await liaisons.locator("[data-liaison-candidate]").first().click();
    await expect(liaisons.getByText("Changes saved")).toBeVisible();
    await expect(liaisons.locator("[data-liaison-summary]")).toContainText("1 contact: Hope Chapel Owner");
    await audit(bPage, "liaisons-1440-chosen", false, "[data-settings-dialog]");

    // ---- A (1440): Connect > Referrals; Refer to another church with in-person consent --------------------------------------------------------------
    await page.goto(`${baseA}/connect/referrals`);
    await expect(page.getByRole("heading", { level: 1, name: "Referrals" })).toBeVisible();
    await expect(page.locator("[data-referrals-received]")).toHaveCount(0); // A has no liaison, so no Received list
    await expect(page.locator("[data-referrals-sent]")).toContainText("No referrals sent");
    await audit(page, "referrals-1440-empty", false);
    await page.locator("[data-refer-church-open]").click();
    const refer = page.locator("[data-refer-church-dialog]");
    await expect(refer.getByRole("button", { name: "Continue" })).toBeDisabled();
    await refer.locator(`[data-referral-church="${hope}"]`).click();
    await audit(page, "refer-1440-church", false, "[data-refer-church-dialog]");
    await refer.getByRole("button", { name: "Continue" }).click();
    await expect(refer).toHaveAttribute("data-step", "details");
    await expect(refer.locator("[data-referral-summary]")).toContainText(grace);
    await expect(refer.locator("[data-referral-summary]")).toContainText(hope);
    await refer.getByLabel("First name").fill("Ana");
    await refer.getByLabel("Email", { exact: true }).fill("ana.referral@example.invalid");
    await refer.getByLabel("Note (optional)").fill("Moving to the area in January.");
    await audit(page, "refer-1440-details", false, "[data-refer-church-dialog]");
    await refer.getByRole("button", { name: "Continue" }).click();
    await expect(refer).toHaveAttribute("data-step", "consent");
    const wording = refer.locator("[data-referral-wording]");
    await expect(wording).toHaveAttribute("data-referral-wording", "church-referral-v1");
    await expect(wording).toContainText(`I agree that ${grace} may share my first name, email address and my note with ${hope} so they can contact me.`);
    await expect(wording).toContainText("Email: ana.referral@example.invalid");
    const sendButton = refer.getByRole("button", { name: "Send referral" });
    await expect(sendButton).toBeDisabled();
    await refer.getByLabel("They agreed in person to this wording").check();
    await expect(sendButton).toBeDisabled(); // the age confirmation is required too
    await refer.getByLabel("They confirmed they are 16 or older").check();
    await expect(refer.getByLabel("Date of consent")).toHaveValue(today());
    await audit(page, "refer-1440-consent", false, "[data-refer-church-dialog]");
    await sendButton.click();
    await expect(refer).toHaveAttribute("data-step", "done");
    await expect(refer.locator("[data-referral-access] code")).toHaveText(/^[a-f0-9]{64}$/);
    await audit(page, "refer-1440-done", false, "[data-refer-church-dialog]");
    await refer.getByRole("button", { name: "Done" }).click();
    await expect(refer).toHaveCount(0);
    const sent = page.locator("[data-referrals-sent]");
    await expect(sent.getByText("Waiting")).toBeVisible();
    await expect(sent.locator("[data-sent-church]").first()).toHaveText(hope); // the receiving church's public name, after sending
    await audit(page, "referrals-1440-sent", false);

    // Three more through the routes: one to decline, one to withdraw, one to report.
    const declineId = await sendByRoute(page, a, b, "Ben");
    const withdrawId = await sendByRoute(page, a, b, "Cara");
    const [{ id: acceptId }] = await admin.q<{ id: string }>("select id from church_referrals where receiving_tenant = $1 order by sent_at limit 1", [b]);

    // ---- B (1440): the inbox; open the first referral (the disclosure) and accept it with Add to my CRM ---------------------------------------------
    await bPage.goto(`${baseB}/connect/referrals`);
    const inbox = bPage.locator("[data-referral-inbox]");
    await expect(inbox.locator("[data-referral-row]")).toHaveCount(3);
    await expect(inbox).not.toContainText("Ana"); // the list carries none of the person's details
    await expect(inbox.locator("[data-referral-church]")).toHaveText([grace, grace, grace]); // the sending church's public name on every row
    await audit(bPage, "inbox-1440", false);
    await inbox.getByRole("link", { name: `${grace} ${reference(acceptId)}`, exact: true }).click();
    const detail = bPage.locator(`[data-referral-detail="${acceptId}"]`);
    await expect(detail.locator('[data-referral-field="firstName"]')).toContainText("Ana");
    await expect(detail.locator('[data-referral-field="contact"]')).toContainText("ana.referral@example.invalid");
    await expect(detail.locator('[data-referral-field="note"]')).toContainText("Moving to the area in January.");
    await expect(detail.locator('[data-referral-field="from"]')).toContainText(grace);
    await expect(detail.locator("[data-referral-history]")).toContainText("Referral sent");
    await audit(bPage, "detail-1440-pending", false);
    await detail.locator("[data-referral-accept-open]").click();
    const acceptDialog = bPage.locator("[data-referral-accept-dialog]");
    await expect(acceptDialog).toContainText(`recorded as a referral from ${grace}`);
    await audit(bPage, "detail-1440-accept-dialog", false, "[data-referral-accept-dialog]");
    await acceptDialog.locator('[data-referral-accept="crm"]').click();
    await toast(bPage, "Referral accepted and added to your CRM");
    await expect(detail.getByText("Accepted", { exact: true }).first()).toBeVisible();
    await expect(detail.locator("[data-referral-history]")).toContainText("Accepted");
    await audit(bPage, "detail-1440-accepted", false);
    const [{ count }] = await admin.q<{ count: string }>("select count(*) from contact_consents where tenant_id = $1 and purpose = 'church_referral_follow_up'", [b]);
    expect(Number(count)).toBe(1);

    // ---- B: decline one from the inbox; it stays listed as Declined and can no longer be opened -----------------------------------------------------
    await bPage.goto(`${baseB}/connect/referrals`);
    const declineRow = inbox.locator(`[data-referral-row="${declineId}"]`);
    await declineRow.locator("[data-referral-decline]").click();
    await expect(bPage.getByRole("alertdialog")).toContainText("Your ministry can no longer open it.");
    await audit(bPage, "inbox-1440-decline-confirm", false, "[role=alertdialog]");
    await bPage.getByRole("alertdialog").getByRole("button", { name: "Decline", exact: true }).click();
    await toast(bPage, "Referral declined");
    await expect(declineRow).toHaveAttribute("data-state", "declined");
    await expect(declineRow.getByRole("link")).toHaveCount(0);
    expect((await bPage.request.get(`/api/workspaces/${b}/church-referrals/${declineId}`)).status()).toBe(404);
    const blocked = await bPage.goto(`${baseB}/connect/referrals/${declineId}`);
    expect(blocked?.status()).toBe(200);
    await expect(bPage.getByText("This referral is not available")).toBeVisible();

    // ---- B: report the declined referral as spam from the row menu --------------------------------------------------------------------------------
    await bPage.goto(`${baseB}/connect/referrals`);
    await declineRow.getByRole("button", { name: "More actions" }).click();
    await bPage.getByRole("menuitem", { name: "Report spam" }).click();
    await expect(bPage.getByRole("alertdialog")).toContainText("Harvest staff review the report.");
    await bPage.getByRole("alertdialog").getByRole("button", { name: "Report", exact: true }).click();
    await toast(bPage, "Reported as spam");
    const [{ spam }] = await admin.q<{ spam: string }>("select count(*) as spam from church_referral_audit where referral_id = $1 and action = 'spam'", [declineId]);
    expect(Number(spam)).toBe(1);

    // ---- A (1440): the sent list shows each state; withdraw the pending one ------------------------------------------------------------------------
    await page.goto(`${baseA}/connect/referrals`);
    await expect(sent.locator(`[data-sent-referral="${acceptId}"]`)).toBeVisible();
    await expect(sent.locator(`[data-sent-church="${acceptId}"]`)).toHaveText(hope);
    await sent.getByRole("button", { name: `Withdraw ${reference(withdrawId)}` }).click();
    await expect(page.getByRole("alertdialog")).toContainText("The receiving church can no longer open it");
    await audit(page, "sent-1440-withdraw-confirm", false, "[role=alertdialog]");
    await page.getByRole("alertdialog").getByRole("button", { name: "Withdraw", exact: true }).click();
    await toast(page, "Referral withdrawn");
    await expect(sent.getByText("Withdrawn")).toBeVisible();
    await expect(sent.getByText("Accepted")).toBeVisible();
    await expect(sent.getByText("Declined")).toBeVisible();
    await expect(sent.getByRole("button", { name: /^Withdraw / })).toHaveCount(0);
    await audit(page, "referrals-1440-states", false);
    expect((await bPage.request.get(`/api/workspaces/${b}/church-referrals/${withdrawId}`)).status()).toBe(404);

    // ---- Phone (390): the same screens full width; the refer dialog and the Settings section full screen ---------------------------------------------
    await page.setViewportSize({ width: 390, height: 844 });
    await bPage.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseA}/connect/referrals`);
    await expect(page.locator('[data-layout="cards"]').first()).toBeVisible();
    await audit(page, "referrals-390-sent", true);
    await page.locator("[data-refer-church-open]").click();
    await refer.locator(`[data-referral-church="${hope}"]`).click();
    await audit(page, "refer-390-church", true, "[data-refer-church-dialog]");
    await refer.getByRole("button", { name: "Continue" }).click();
    await refer.getByLabel("First name").fill("Dan");
    await refer.getByRole("radio", { name: "Phone" }).click();
    await refer.getByLabel("Phone", { exact: true }).fill("+1 202 555 0143");
    await audit(page, "refer-390-details", true, "[data-refer-church-dialog]");
    await refer.getByRole("button", { name: "Continue" }).click();
    await expect(refer.locator("[data-referral-wording]")).toContainText("my first name, phone number and my note");
    await audit(page, "refer-390-consent", true, "[data-refer-church-dialog]");
    await page.keyboard.press("Escape");
    await expect(refer).toHaveCount(0);
    await bPage.goto(`${baseB}/connect/referrals`);
    await expect(bPage.locator('[data-layout="cards"]').first()).toBeVisible();
    await audit(bPage, "inbox-390", true);
    await bPage.goto(`${baseB}/connect/referrals/${acceptId}`);
    await expect(bPage.locator(`[data-referral-detail="${acceptId}"]`)).toBeVisible();
    await audit(bPage, "detail-390-accepted", true);
    await bPage.goto(`${baseB}/crm/people?settings=referrals`);
    await expect(bPage.locator("[data-referral-liaisons-panel]")).toBeVisible();
    await audit(bPage, "liaisons-390", true, "[data-settings-dialog]");

    // ---- A church with no published public name shows the neutral label in the inbox, the detail and the sent list --------------------------------
    await admin.q("update ministry_profile_fields set visibility = 'staff' where tenant_id = $1 and field = 'name'", [a]);
    await bPage.goto(`${baseB}/connect/referrals`);
    await expect(inbox.locator("[data-referral-church]").first()).toHaveText("Unnamed church");
    await expect(inbox).not.toContainText(grace);
    await audit(bPage, "inbox-390-unnamed", true);
    await bPage.goto(`${baseB}/connect/referrals/${acceptId}`);
    await expect(bPage.locator('[data-referral-field="from"]')).toHaveText(/Unnamed church/);
    await admin.q("update ministry_profile_fields set visibility = 'public' where tenant_id = $1 and field = 'name'", [a]);
    await admin.q("update ministry_profile_fields set visibility = 'staff' where tenant_id = $1 and field = 'name'", [b]);
    await page.goto(`${baseA}/connect/referrals`);
    await expect(sent.locator(`[data-sent-church="${acceptId}"]`)).toHaveText("Unnamed church");
    await admin.q("update ministry_profile_fields set visibility = 'public' where tenant_id = $1 and field = 'name'", [b]);

    // ---- A viewer: no Referrals entry, a not-found page and 404 routes; a B member who is not a liaison cannot read a referral -----------------------
    const viewer = await context(browser), viewerMail = email("viewer");
    await signIn(viewer, viewerMail);
    expect((await page.request.put(`/api/workspaces/${a}/members`, { headers, data: { email: viewerMail, role: "viewer" } })).status()).toBe(200);
    expect((await viewer.goto(`${baseA}/connect/referrals`))?.status()).toBe(404);
    expect((await viewer.request.get(`/api/workspaces/${a}/church-referrals?view=outbox`)).status()).toBe(404);
    expect((await viewer.request.post(`/api/workspaces/${a}/church-referrals`, { headers, data: { receivingTenant: b } })).status()).toBe(404);
    await viewer.goto(`${baseA}/crm/people`);
    await expect(viewer.getByRole("link", { name: "Referrals", exact: true })).toHaveCount(0);
    await viewer.context().close();
    const member = await context(browser), memberMail = email("member");
    await signIn(member, memberMail);
    expect((await bPage.request.put(`/api/workspaces/${b}/members`, { headers, data: { email: memberMail, role: "member" } })).status()).toBe(200);
    expect((await member.request.get(`/api/workspaces/${b}/church-referrals/${acceptId}`)).status()).toBe(404);
    expect((await member.request.get(`/api/workspaces/${b}/church-referrals?view=inbox`)).status()).toBe(404);
    expect((await member.request.get(`/api/workspaces/${b}/church-referrals/liaisons`)).status()).toBe(404);
    await member.context().close();
    await bPage.context().close();
  } finally { await admin.end(); }
  expect(errors).toEqual([]);
});
