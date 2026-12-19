import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Settings > Members (ministry administration screens, 5 Dec 2026): the member list, Invite with access per area, open invitations with Revoke and the
// member sheet, at 1280 and 390, light and dark, with axe, sideways-scroll and 44px checks. A plain member and a viewer get no Members section and the
// access routes refuse them. Synthetic data only; nothing is sent. Screenshots go to ACCESS_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const dir = process.env.ACCESS_SHOTS ?? "test-results/access-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const headers = { origin };
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const panel = (page: Page) => page.locator("[data-members-panel]");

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
async function openMembers(page: Page, base: string) {
  await page.goto(`${base}/crm/people?settings=members`);
  await expect(settings(page)).toBeVisible();
  await expect(panel(page).locator("[data-member-row]").first()).toBeVisible();
  await expect(panel(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
}

test("settings members: list, invite with access per area, revoke, edit; desktop and phone, light and dark; members and viewers refused", async ({ page, browser }) => {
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

  // ---- Desktop: the list, search with the no-match state, the role chips -------------------------------------------------------------------------
  await openMembers(page, base);
  await expect(settings(page).getByRole("button", { name: "Members and access", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(panel(page).locator("[data-member-row]")).toHaveCount(4);
  await expect(panel(page).locator("[data-members-count]")).toHaveText("4 members");
  await audit(page, "access-1280-members", false);
  await panel(page).getByRole("searchbox", { name: "Search by name or email" }).fill("zzz");
  await expect(panel(page).getByText("No members match these filters")).toBeVisible();
  await panel(page).getByRole("button", { name: "Reset filters" }).click();
  await panel(page).getByRole("navigation", { name: "Role" }).getByRole("button", { name: "Viewer", exact: true }).click();
  await expect(panel(page).locator("[data-member-row]")).toHaveCount(1);
  await expect(panel(page).locator("[data-member-row]")).toContainText("Vera Viewer");
  await panel(page).getByRole("navigation", { name: "Role" }).getByRole("button", { name: "All", exact: true }).click();

  // ---- Invite a collaborator with People and CRM at View and Volunteers at Manage; the invitation is listed, then revoked ----------------------
  await panel(page).locator("[data-invite-open]").click();
  const invite = page.getByRole("dialog", { name: "Invite to the ministry" });
  await expect(invite).toBeVisible();
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(invite.getByText("Enter a valid email address.")).toBeVisible();
  await invite.getByRole("textbox", { name: "Email address" }).fill("helper@example.test");
  await invite.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Collaborator", exact: true }).click();
  await expect(invite.locator("[data-grant-area]")).toHaveCount(13);
  await invite.locator('[data-grant-area="crm"]').getByRole("radio", { name: "View" }).click();
  await invite.locator('[data-grant-area="volunteers"]').getByRole("radio", { name: "Manage" }).click();
  await expect(invite.getByText("2 of 13 areas")).toBeVisible();
  // The chosen level is filled (the opt-in filled ToggleGroup), so it reads in light and dark.
  const chosen = invite.locator('[data-grant-area="crm"] [data-state="on"]');
  await expect(chosen).toHaveText("View");
  expect(await chosen.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(await invite.locator('[data-grant-area="crm"] [data-state="off"]').first().evaluate((element) => getComputedStyle(element).backgroundColor));
  await invite.evaluate((element) => { element.scrollTop = 0; });
  await audit(page, "access-1280-invite", false, "[data-invite-dialog]");
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await toast(page, "Invitation created for helper@example.test");
  await expect(invite).toHaveCount(0);
  const row = panel(page).locator('[data-invitation="helper@example.test"]');
  await expect(row).toContainText("Collaborator");
  await expect(row).toContainText(/Expires/);
  await audit(page, "access-1280-invitations", false);
  await row.getByRole("button", { name: "Revoke the invitation for helper@example.test" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke", exact: true }).click();
  await toast(page, "Invitation revoked");
  await expect(row).toHaveCount(0);
  expect(((await (await page.request.get(`/api/workspaces/${tenant}/invitations`)).json()) as { status: string }[]).map((item) => item.status)).toEqual(["revoked"]);

  // ---- Edit a member: Ana becomes a collaborator with People and CRM at View; kept on reopen ---------------------------------------------------
  await panel(page).getByRole("button", { name: "Actions for Ana Pop" }).click();
  await page.getByRole("menuitem", { name: "Edit access" }).click();
  const sheet = page.locator("[data-member-sheet]");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Collaborator", exact: true }).click();
  await sheet.locator('[data-grant-area="crm"]').getByRole("radio", { name: "View" }).click();
  await audit(page, "access-1280-member", false, "[data-member-sheet]");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await toast(page, "Access saved for Ana Pop");
  const stored = ((await (await page.request.get(access)).json()) as { email: string; role: string; grants: Record<string, string> }[]).find((item) => item.email === ana.email);
  expect(stored).toMatchObject({ role: "collaborator", grants: { crm: "view" } });
  await expect(panel(page).locator(`[data-member-row="${ana.email}"]`).locator("xpath=ancestor::tr")).toContainText("1 area");
  // The owner's own row is read-only.
  await panel(page).getByRole("button", { name: "Actions for Grace Owner" }).click();
  await page.getByRole("menuitem", { name: "View access" }).click();
  await expect(page.locator("[data-member-sheet] [data-owner-locked]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-member-sheet]")).toHaveCount(0);

  // ---- Phone (390): the same section full screen, the invite dialog and the member sheet full screen ------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await openMembers(page, base);
  await expect(panel(page).locator("[data-invite-open]")).toBeVisible();
  // The search is the shared phone pill (#450): a 38px pill, as tall as the round +, inside a 44px tap target.
  const pill = await panel(page).locator("[data-phone-pill-search]").evaluate((element) => { const before = getComputedStyle(element, "::before"), hit = element.getBoundingClientRect().height;
    return { hit, height: hit - parseFloat(before.top) - parseFloat(before.bottom), round: parseFloat(before.borderTopLeftRadius) >= (hit - 6) / 2 }; });
  const plus = await panel(page).locator("[data-invite-open]").evaluate((element) => { const before = getComputedStyle(element, "::before"); return element.getBoundingClientRect().height - parseFloat(before.top) - parseFloat(before.bottom); });
  expect(pill.hit).toBeGreaterThanOrEqual(43.5);
  expect(pill.round).toBe(true);
  expect(Math.abs(pill.height - plus)).toBeLessThan(0.5);
  await audit(page, "access-390-members", true);
  await panel(page).locator("[data-invite-open]").click();
  await page.getByRole("dialog", { name: "Invite to the ministry" }).getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Collaborator", exact: true }).click();
  await audit(page, "access-390-invite", true, "[data-invite-dialog]");
  await page.getByRole("dialog", { name: "Invite to the ministry" }).getByRole("button", { name: "Cancel" }).click();
  await panel(page).locator("[data-member-list]").getByRole("button", { name: "Actions for Ana Pop" }).click();
  await expect(page.locator("[data-member-sheet]")).toBeFocused();
  await audit(page, "access-390-member", true, "[data-member-sheet]");
  // The sheet covers the Settings back bar: one back button is visible, reachable and on top.
  await expect(page.getByRole("button", { name: "Back to settings", exact: true })).toHaveCount(0);
  const bar = await page.getByTestId("settings-back-bar").boundingBox();
  expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest("[data-member-sheet]")), [bar!.x + 22, bar!.y + bar!.height / 2])).toBe(true);
  await page.locator("[data-member-sheet]").getByTestId("phone-detail-back").click();
  await expect(page.locator("[data-member-sheet]")).toHaveCount(0);

  // ---- Refusals: an admin sees Members, a viewer does not; a viewer and a collaborator are refused by the routes -------------------------------------------------------------------------------
  for (const [who, label, sees] of [[ben.page, "admin", true], [vera.page, "viewer", false]] as const) {
    await who.goto(`${base}/crm/people?settings=members`);
    await expect(settings(who)).toBeVisible();
    await expect(settings(who).getByRole("button", { name: "Members and access", exact: true }), label).toHaveCount(sees ? 1 : 0);
  }
  for (const [who, label] of [[vera.page, "viewer"], [ana.page, "collaborator"]] as const) {
    expect([403, 404], `${label} reads access`).toContain((await who.request.get(access)).status());
    expect([403, 404], `${label} changes access`).toContain((await who.request.put(access, { headers, data: { userId: "x", role: "admin", grants: {} } })).status());
    expect([403, 404], `${label} invites`).toContain((await who.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email: "x@example.test", role: "member", grants: {} } })).status());
  }
  expect(errors).toEqual([]);
});
