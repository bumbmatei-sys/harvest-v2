import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Settings > Members and access (Settings rework, part 3): the team list with role chips, Invite with access per area, Invitations with a new link or Revoke, one
// member's role, access and Remove, and Ownership (send, accept) as screens, at 1280 and 390, light and dark, with axe, sideways-scroll and 44px checks. A plain member and a viewer get no Members section and the
// access routes refuse them. Synthetic data only; nothing is sent. Screenshots go to ACCESS_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const dir = process.env.ACCESS_SHOTS ?? "test-results/access-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const headers = { origin };
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const panel = (page: Page) => page.locator("[data-members-panel]");
const screen = (page: Page, key: string) => page.locator(`[data-settings-screen="${key}"], [data-member-screen]`).first();

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean, scope = "[data-settings-dialog]") {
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
async function person(browser: Browser, owner: Page, tenant: string, name: string, role: "admin" | "member" | "viewer") {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role } })).status()).toBe(200);
  return { page, email };
}
async function toast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
}
async function open(page: Page, base: string, key = "members", marker = "[data-members-panel]") {
  await page.goto(`${base}/crm/people?settings=${key}`);
  await expect(settings(page)).toBeVisible();
  await expect(page.locator(marker).first()).toBeVisible();
  await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
}
const row = (page: Page, name: RegExp | string) => settings(page).getByRole("button", { name });

test("settings members: team, invite, invitations, member access, remove, ownership; desktop and phone, light and dark; members and viewers refused", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}`, access = `/api/workspaces/${tenant}/access`;
  const ana = await person(browser, page, tenant, "Ana Pop", "member");
  const ben = await person(browser, page, tenant, "Ben Stone", "admin");
  const vera = await person(browser, page, tenant, "Vera Viewer", "viewer");

  // A plain member: no Members section, and the access routes refuse.
  await ana.page.goto(`${base}/crm/people?settings=members`);
  await expect(settings(ana.page)).toBeVisible();
  await expect(settings(ana.page).getByRole("button", { name: "Members and access", exact: true })).toHaveCount(0);
  expect([403, 404], "member reads access").toContain((await ana.page.request.get(access)).status());

  // ---- Desktop: the team and the role chips -------------------------------------------------------------------------------------------------
  await open(page, base);
  await expect(settings(page).getByRole("button", { name: "Members and access", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(panel(page).locator("[data-settings-row]").filter({ hasText: "@" })).toHaveCount(4);
  await expect(panel(page).getByText("Team \u00b7 4")).toBeVisible();
  await audit(page, "access-1280-members", false);
  await panel(page).getByRole("navigation", { name: "Role" }).getByRole("button", { name: "Viewer", exact: true }).click();
  await expect(panel(page).getByText("Team \u00b7 1")).toBeVisible();
  await expect(row(page, /Vera Viewer/)).toBeVisible();
  await panel(page).getByRole("navigation", { name: "Role" }).getByRole("button", { name: "All", exact: true }).click();

  // ---- Invite a collaborator with People and CRM at View and Volunteers at Manage; Invitations lists it, a new link, then Revoke -----------------
  await panel(page).locator("[data-invite-open]").click();
  const invite = page.getByRole("dialog", { name: "Invite a member" });
  await expect(invite).toBeVisible();
  await invite.getByRole("textbox", { name: "Email address" }).fill("helper@example.test");
  // Crossing 1024px with the form open keeps its shape and what was typed.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 834, height: 1194 });
  await expect(invite.getByRole("textbox", { name: "Email address" })).toHaveValue("helper@example.test");
  await page.setViewportSize(size);
  await invite.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Collaborator", exact: true }).click();
  await invite.locator('[data-grant-area="crm"]').getByRole("radio", { name: "View" }).click();
  await invite.locator('[data-grant-area="volunteers"]').getByRole("radio", { name: "Manage" }).click();
  await expect(invite.getByText("2 of 13 areas")).toBeVisible();
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await toast(page, "Invitation created for helper@example.test");
  await expect(invite).toHaveCount(0);
  await settings(page).getByRole("button", { name: /^Manage invitations/ }).click();
  await expect(page).toHaveURL(/settings=members(%2F|\/)invitations/);
  await expect(screen(page, "members/invitations")).toBeVisible();
  await expect(row(page, /helper@example.test/)).toContainText("Collaborator");
  await expect(row(page, /helper@example.test/)).toContainText(/Expires/);
  await audit(page, "access-1280-invitations", false);
  await row(page, /helper@example.test/).click();
  const manage = page.getByRole("dialog", { name: "Manage invitation" });
  await expect(manage).toBeVisible();
  await manage.getByRole("button", { name: "Copy a new link" }).click();
  await expect(manage).toHaveCount(0);
  await row(page, /helper@example.test/).click();
  await manage.getByRole("button", { name: "Revoke invitation" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await toast(page, "Invitation revoked");
  await expect(settings(page).getByText("No pending invitations")).toBeVisible();
  expect(((await (await page.request.get(`/api/workspaces/${tenant}/invitations`)).json()) as { status: string }[]).map((item) => item.status)).toEqual(["revoked"]);

  // ---- One member: Ana becomes a collaborator with People and CRM at View; kept on reopen -----------------------------------------------------
  await open(page, base);
  await row(page, /Ana Pop/).click();
  await expect(screen(page, "members/member")).toBeVisible();
  await settings(page).getByRole("combobox", { name: "Role", exact: true }).selectOption("collaborator");
  await settings(page).locator('select[data-grant-area="crm"]').selectOption("view");
  await audit(page, "access-1280-member", false);
  await settings(page).getByRole("button", { name: "Save", exact: true }).click();
  await toast(page, "Access saved for Ana Pop");
  const stored = ((await (await page.request.get(access)).json()) as { email: string; role: string; grants: Record<string, string> }[]).find((item) => item.email === ana.email);
  expect(stored).toMatchObject({ role: "collaborator", grants: { crm: "view" } });
  // The owner's own row is read-only and has no Remove.
  await open(page, base);
  await row(page, /Grace Owner/).click();
  await expect(settings(page).locator("[data-owner-locked]")).toBeVisible();
  await expect(settings(page).getByRole("button", { name: "Remove member" })).toHaveCount(0);

  // ---- Remove Vera -----------------------------------------------------------------------------------------------------------------------
  await open(page, base);
  await row(page, /Vera Viewer/).click();
  await settings(page).getByRole("button", { name: "Remove member" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
  await toast(page, "Member removed");
  expect(((await (await page.request.get(access)).json()) as { email: string }[]).some((item) => item.email === vera.email)).toBe(false);

  // ---- An admin without the admin-management right sees another admin read-only; forced changes are refused ------------------------------------------
  const cara = await person(browser, page, tenant, "Cara Hill", "admin");
  const people = ((await (await page.request.get(access)).json()) as { userId: string; email: string }[]);
  const caraId = people.find((item) => item.email === cara.email)!.userId;
  await open(ben.page, base);
  await row(ben.page, /Cara Hill/).click();
  await expect(ben.page.locator("[data-admin-locked]")).toBeVisible();
  await expect(ben.page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await expect(ben.page.getByRole("button", { name: "Remove member" })).toHaveCount(0);
  expect((await ben.page.request.put(access, { headers, data: { userId: caraId, role: "member", grants: {} } })).status(), "admin changes an admin").toBeGreaterThanOrEqual(400);
  expect((await ben.page.request.delete(`/api/workspaces/${tenant}/members/${caraId}`, { headers })).status(), "admin removes an admin").toBeGreaterThanOrEqual(400);
  expect(((await (await page.request.get(access)).json()) as { email: string; role: string }[]).find((item) => item.email === cara.email)?.role).toBe("admin");

  // ---- A sole owner is not offered Leave, and a forced leave is refused -------------------------------------------------------------------------------
  await open(page, base);
  await row(page, /Grace Owner/).click();
  await expect(settings(page).locator("[data-owner-locked]")).toBeVisible();
  await expect(settings(page).getByRole("button", { name: "Leave ministry" })).toHaveCount(0);
  const leave = await page.request.post(`/api/workspaces/${tenant}/leave`, { headers, data: {} });
  expect(leave.status()).toBe(409);
  expect(await leave.text()).toContain("A ministry must keep at least one owner.");

  // ---- Ownership: the owner offers it to Ben (an admin); Ben declines; offered again, a third admin sees no Accept or Decline and a forced accept is refused; the owner cancels; offered once more, Ben accepts -
  const offer = async () => {
    await open(page, base, "members/ownership", '[data-settings-screen="members/ownership"]');
    await row(page, /Ben Stone/).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Send request", exact: true }).click();
    await toast(page, "Transfer request sent");
    await expect(settings(page).getByText("Pending transfer")).toBeVisible();
  };
  await open(page, base, "members/ownership", '[data-settings-screen="members/ownership"]');
  await audit(page, "access-1280-ownership", false);
  await offer();
  await open(ben.page, base, "members/ownership", '[data-settings-screen="members/ownership"]');
  await expect(ben.page.locator("[data-ownership-request]")).toBeVisible();
  await ben.page.getByRole("button", { name: "Decline", exact: true }).click();
  await toast(ben.page, "Transfer declined");
  await offer();
  await open(cara.page, base, "members/ownership", '[data-settings-screen="members/ownership"]');
  await expect(cara.page.getByRole("heading", { name: "Current owner" })).toBeVisible();
  // A third admin is not shown the offer at all.
  await expect(cara.page.locator("[data-ownership-request]")).toHaveCount(0);
  await expect(cara.page.getByText("Pending transfer")).toHaveCount(0);
  await expect(cara.page.getByRole("button", { name: /Accept ownership|Decline/ })).toHaveCount(0);
  const pending = ((await (await page.request.get(`/api/workspaces/${tenant}/ownership-transfer`)).json()) as { offer: { id: string } }).offer;
  expect((await cara.page.request.post(`/api/workspaces/${tenant}/ownership-transfer`, { headers, data: { action: "accept", offerId: pending.id } })).status(), "third admin accepts").toBeGreaterThanOrEqual(400);
  await open(page, base, "members/ownership", '[data-settings-screen="members/ownership"]');
  await settings(page).getByRole("button", { name: "Cancel transfer" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel transfer", exact: true }).click();
  await toast(page, "Transfer cancelled");
  await expect(settings(page).getByText("Pending transfer")).toHaveCount(0);
  await offer();
  await open(ben.page, base, "members/ownership", '[data-settings-screen="members/ownership"]');
  await expect(ben.page.locator("[data-ownership-request]")).toBeVisible();
  // A sign-in older than 15 minutes must sign in again before taking the ministry over; nothing changes.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const age = (minutes: number) => admin.query("update sessions set created_at = now() - make_interval(mins => $2) where user_id = (select id from users where email = $1)", [ben.email, minutes]);
  try {
    await age(20);
    await ben.page.getByRole("button", { name: "Accept ownership" }).click();
    await expect(ben.page.getByRole("alert").filter({ hasText: "sign in again" })).toBeVisible();
    await expect(ben.page.getByRole("button", { name: "Sign in again", exact: true })).toBeVisible();
    await audit(ben.page, "access-1280-ownership-reauth", false);
    await age(0);
  } finally { await admin.end(); }
  await ben.page.getByRole("button", { name: "Accept ownership" }).click();
  await toast(ben.page, "You are now the owner");
  const roles = ((await (await ben.page.request.get(access)).json()) as { email: string; role: string }[]);
  expect(roles.find((item) => item.email === ben.email)?.role).toBe("owner");

  // ---- Phone (390): the same screens full screen -------------------------------------------------------------------------------------------
  await ben.page.setViewportSize({ width: 390, height: 844 });
  await open(ben.page, base);
  await audit(ben.page, "access-390-members", true);
  // Invite is the reference's bottom sheet on a phone.
  await ben.page.locator("[data-invite-open]").click();
  const sheet = ben.page.getByRole("dialog", { name: "Invite a member" });
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((element) => getComputedStyle(element).position === "fixed" && element.getBoundingClientRect().bottom >= innerHeight - 1)).toBe(true);
  await sheet.getByRole("combobox", { name: "Role" }).click();
  await ben.page.getByRole("option", { name: "Collaborator", exact: true }).click();
  await audit(ben.page, "access-390-invite", true, "[data-invite-dialog]");
  await sheet.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await row(ben.page, /Ana Pop/).click();
  await expect(screen(ben.page, "members/member")).toBeVisible();
  await audit(ben.page, "access-390-member", true);
  await ben.page.getByRole("button", { name: /^Ministry role/ }).click();
  const picker = ben.page.getByRole("dialog", { name: "Choose a role" });
  await expect(picker).toBeVisible();
  await audit(ben.page, "access-390-member-role", true, "[data-slot=phone-sheet]");
  await picker.getByRole("button", { name: "Collaborator", exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(ben.page.getByRole("button", { name: /^Ministry role/ })).toContainText("Collaborator");
  await ben.page.goto(`${base}/crm/people?settings=members/invitations`);
  await expect(screen(ben.page, "members/invitations")).toBeVisible();
  await audit(ben.page, "access-390-invitations", true);
  await ben.page.goto(`${base}/crm/people?settings=members/ownership`);
  await expect(screen(ben.page, "members/ownership")).toBeVisible();
  await audit(ben.page, "access-390-ownership", true);

  // ---- Refusals: an admin sees Members, a collaborator and a plain member do not ----------------------------------------------------------------
  for (const [who, label] of [[ana.page, "collaborator"], [vera.page, "removed viewer"]] as const) {
    expect([403, 404], `${label} reads access`).toContain((await who.request.get(access)).status());
    expect([403, 404], `${label} invites`).toContain((await who.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email: "x@example.test", role: "member", grants: {} } })).status());
  }
  expect(errors).toEqual([]);
});
