import { Client } from "pg";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The phone Settings list (5 Dec 2026): below 768px the Settings pop-up is one full-screen list (the person, You, Ministry, the task reminder switches
// and Account) and each section opens full screen with the round back button. Desktop keeps the side list. At 390 and 1280, light and dark, with axe,
// sideways-scroll and 44px checks. Synthetic data only. Screenshots go to SETTINGS_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const dir = process.env.SETTINGS_SHOTS ?? "audit-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const headers = { origin };
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const home = (page: Page) => settings(page).locator("[data-settings-home]");
const row = (page: Page, id: string) => settings(page).locator(`[data-settings-row="${id}"]`);
const group = (page: Page, id: string) => settings(page).locator(`[data-settings-group="${id}"]`);

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-settings-dialog]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    // The two root lists are shot at their full length.
    const size = page.viewportSize()!;
    if (name === "list" || name === "personal") await page.setViewportSize({ width: size.width, height: await home(page).evaluate((node) => Math.ceil(node.parentElement!.scrollHeight + node.parentElement!.getBoundingClientRect().top)) });
    await page.screenshot({ path: `${dir}/settings-${name}${phone ? "-390" : ""}-${mode}.png` });
    await page.setViewportSize(size);
  }
  await scheme(page, "light");
}
async function ready(page: Page) { await expect(page.locator("[data-hydrated=true]")).toBeVisible(); }
async function openFromPhoneMenu(page: Page) {
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: /^Settings/ }).click(); // the phone account sheet
  await expect(home(page)).toBeVisible();
}
async function preferences(page: Page, tenant: string) {
  return (await (await page.request.get(`/api/workspaces/${tenant}/crm/notifications`)).json()).preferences as { due: boolean; overdue: boolean };
}
async function person(browser: Browser, owner: Page, tenant: string, role: "member" | "admin") {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Ruth Member", locale: null, cityRegion: null } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role } })).status()).toBe(200);
  return { page, context };
}

test("phone settings list: groups and values, a section full screen with back, a reminder switch, account rows; desktop unchanged; a member sees no Ministry", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  const email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;

  // ---- The list: opened from the phone menu at ?settings=home --------------------------------------------------------------------------------
  await page.goto(`${root}/crm/people`); await ready(page);
  await openFromPhoneMenu(page);
  await expect(page).toHaveURL(/[?&]settings=home/);
  await page.mouse.move(1, 1);
  // Opens like a native screen: focus is on the screen, not on its first row.
  await expect(settings(page)).toBeFocused();
  const box = await settings(page).boundingBox();
  expect([Math.round(box!.width), Math.round(box!.height)]).toEqual([390, 844]);
  await expect(settings(page).getByRole("navigation", { name: "Settings sections" })).toHaveCount(0);
  await expect(home(page).getByText("Grace Owner", { exact: true })).toBeVisible();
  await expect(home(page).getByText("Grace Community Church", { exact: true }).first()).toBeVisible(); // the Ministry view's profile card shows the ministry; the email shows in the Personal view
  await expect(settings(page).getByRole("button", { name: /photo/i })).toHaveCount(0);
  const labels = async (id: string) => (await group(page, id).locator("[data-slot=item-title]").allInnerTexts());
  // The reference's sections and rows, in its order.
  expect(await labels("ministry")).toEqual(["Ministry details", "Public identity", "Branding", "Locations and service times"]);
  expect(await labels("team")).toEqual(["Members and access", "Invitations", "Ownership"]);
  expect(await labels("general")).toEqual(["General preferences", "Automatic steps", "Module setup", "Connections", "Domains"]);
  expect(await labels("finance")).toEqual(["Financial preferences", "Payment connections"]);
  expect(await labels("organization")).toEqual(["Church network", "Referrals"]);
  expect(await labels("subscription")).toEqual(["Plan and usage", "Billing"]);
  expect(await labels("administration")).toEqual(["Data management", "Activity and audit history", "Danger zone"]);
  // A row with nothing behind it yet says so, keeps its arrow and opens the Coming soon screen.
  for (const id of ["payments", "billing", "audit"]) await expect(row(page, id).locator("[data-settings-value]"), id).toHaveText("Coming soon");
  await expect(row(page, "locations").locator("[data-settings-value]")).toHaveCount(0);
  // The longest label stays on one line beside "Coming soon".
  expect((await row(page, "audit").boundingBox())!.height).toBeLessThanOrEqual((await row(page, "billing").boundingBox())!.height + 1);
  await row(page, "billing").click();
  await expect(settings(page).getByRole("heading", { name: "Billing is coming soon" })).toBeVisible();
  await expect(row(page, "payment-method")).toContainText("None");
  await audit(page, "billing-soon", true);
  await settings(page).getByRole("button", { name: "View plan and usage" }).click();
  await expect(page).toHaveURL(/[?&]settings=plan/);
  await settings(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  await row(page, "payments").click();
  await expect(settings(page).getByRole("heading", { name: "Payment connections are coming soon" })).toBeVisible();
  await settings(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  await expect(home(page)).toBeVisible();
  await expect(group(page, "identity")).toHaveCount(0);
  await expect(settings(page).getByRole("tablist", { name: "Settings view" }).getByRole("tab")).toHaveText(["Ministry", "Personal"]);
  await expect(home(page).locator("[data-settings-role]")).toHaveText("Owner");
  await expect(row(page, "ministry").locator("[data-settings-value]")).toHaveText("Church");
  await expect(row(page, "members").locator("[data-settings-value]")).toHaveText("1");
  for (const id of ["ministry", "members", "connections", "data"]) expect((await row(page, id).boundingBox())!.height, `${id} row`).toBeGreaterThanOrEqual(44);
  expect((await settings(page).getByRole("button", { name: "Close", exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await audit(page, "list", true);

  // ---- Opening Settings creates nothing: no public page, reserved handle or audit entry ----------------------------------------------------
  const bio = await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio?peek=1`)).json();
  expect(bio).toEqual({ handle: null, coverFileId: null, photoFileId: null });
  const admin = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
  await admin.connect();
  try {
    const counts = await admin.query("select (select count(*)::int from bio_pages where tenant_id=$1) as pages, (select count(*)::int from audit_logs where tenant_id=$1 and action='bio.create') as entries", [tenant]);
    expect(counts.rows[0]).toEqual({ pages: 0, entries: 0 });
  } finally { await admin.end(); }

  // ---- A section full screen: Members, with the round back button; back returns to the list --------------------------------------------------
  await row(page, "members").click();
  await expect(page).toHaveURL(/[?&]settings=members/);
  await expect(settings(page).locator("[data-members-panel] [data-settings-row]").first()).toBeVisible();
  await expect(settings(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
  const back = settings(page).getByRole("button", { name: "Back to settings", exact: true });
  expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(settings(page).getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  await expect(settings(page).getByTestId("settings-back-bar")).toContainText("Members and access");
  await audit(page, "members", true);
  await back.click();
  await expect(home(page)).toBeVisible();
  await expect(page).toHaveURL(/[?&]settings=home/);
  // A deep link to a section opens it full screen; back goes to the list.
  await page.goto(`${root}/crm/people?settings=appearance`); await ready(page);
  await expect(settings(page).getByRole("radiogroup", { name: "Themes" })).toBeVisible();
  await settings(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  await expect(home(page)).toBeVisible();

  // ---- Notifications: the task reminder switches, stored by the route the CRM bell uses -------------------------------------------------------
  await settings(page).getByRole("tab", { name: "Personal" }).click();
  await expect(row(page, "appearance").locator("[data-settings-value]")).toHaveText("System");
  await row(page, "notifications").click();
  await expect(page).toHaveURL(/[?&]settings=notifications/);
  const due = row(page, "reminder-due").getByRole("switch");
  await expect(due).toBeEnabled();
  await expect(due).toBeChecked();
  await due.click();
  await expect(due).not.toBeChecked();
  await expect.poll(async () => (await preferences(page, tenant)).due).toBe(false);
  await audit(page, "switch-off", true);
  await row(page, "reminder-due").click({ position: { x: 60, y: 20 } }); // the whole row is the switch's tap area
  await expect(due).toBeChecked();
  await expect.poll(async () => (await preferences(page, tenant)).due).toBe(true);
  expect((await preferences(page, tenant)).overdue).toBe(true);
  // ---- Security and Privacy and data hold what the old Account group did ------------------------------------------------------------------
  await settings(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  await settings(page).getByRole("tab", { name: "Personal" }).click();
  await row(page, "security").click();
  expect(await settings(page).locator("[data-settings-row]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-settings-row")))).toEqual(["devices", "email", "sign-out", "sign-out-everywhere"]);
  await audit(page, "security", true);
  await settings(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  await settings(page).getByRole("tab", { name: "Personal" }).click();
  await row(page, "privacy").click();
  await row(page, "personal-data").click();
  await expect(row(page, "delete-account")).toHaveAttribute("href", "/account/delete");
  await expect(row(page, "delete-account").locator("[data-slot=item-title]")).toHaveClass(/text-destructive/);
  await settings(page).getByRole("button", { name: "Privacy and permissions", exact: true }).click();
  await settings(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  // ---- The Personal view: the reference's sections and rows, no ministry ones; a search finds any row ---------------------------------------
  await settings(page).getByRole("tab", { name: "Personal" }).click();
  expect(await labels("identity")).toEqual(["Profile", "Account", "Community profiles"]);
  expect(await labels("preferences")).toEqual(["Appearance", "Notifications", "Language and region", "Calendar sync"]);
  expect(await labels("privacy")).toEqual(["Privacy and permissions", "Security and devices", "Personal data"]);
  expect(await labels("memberships")).toEqual(["My ministries", "Connected applications"]);
  expect(await labels("activity")).toEqual(["Purchases and receipts"]);
  expect(await labels("support")).toEqual(["Help and support", "Terms and privacy", "About Harvest"]);
  expect(await labels("actions")).toEqual(["Sign out", "Delete account"]);
  await expect(row(page, "delete-account")).toHaveAttribute("href", "/account/delete");
  await expect(home(page).getByText(email, { exact: true }).first()).toBeVisible();
  await expect(group(page, "ministry")).toHaveCount(0);
  await audit(page, "personal", true);
  await settings(page).getByRole("button", { name: "Search settings", exact: true }).click();
  await page.getByPlaceholder("Find a setting").fill("terms");
  await expect(page.locator('[data-settings-row="result-row-legal"]')).toContainText("Coming soon");
  await page.getByPlaceholder("Find a setting").fill("billing");
  await page.getByRole("button", { name: "Plan and usage", exact: true }).click();
  await expect(page).toHaveURL(/[?&]settings=plan/);
  await page.keyboard.press("Escape");
  await expect(settings(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/settings=/);

  // ---- Desktop: the side list holds the list's own rows and opens on the ministry's first ---------------------------------------------------
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${root}/crm/people`); await ready(page);
  await page.getByRole("button", { name: "Account menu", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/[?&]settings=ministry/);
  await expect(settings(page).getByRole("heading", { name: "Ministry details", level: 2, exact: true })).toBeVisible();
  const nav = settings(page).getByRole("navigation", { name: "Settings sections" });
  expect(await nav.getByRole("button").allInnerTexts()).toEqual(expect.arrayContaining(["Public identity", "Locations", "Members and access", "Ownership", "Financial preferences", "Billing", "Activity and audit history"]));
  await expect(home(page)).toHaveCount(0);
  await expect(settings(page).getByTestId("settings-back-bar")).toHaveCount(0);
  // The open item is marked with the app side menu's own darker fill, not the list's background.
  const fill = (element: Element) => { for (let at: Element | null = element; at; at = at.parentElement) { const colour = getComputedStyle(at).backgroundColor; if (colour !== "rgba(0, 0, 0, 0)") return colour; } return ""; };
  expect(await nav.locator('[aria-current="page"]').evaluate(fill)).not.toBe(await nav.evaluate(fill));
  // Search is a field over the side list: results take the sections' place and no drawer opens.
  await settings(page).getByPlaceholder("Find a setting").fill("billing");
  await expect(page.locator("[data-settings-search-sheet]")).toHaveCount(0);
  await expect(nav).toHaveCount(0);
  await settings(page).locator("[data-settings-results]").getByRole("button", { name: "Plan and usage", exact: true }).click();
  await expect(page).toHaveURL(/[?&]settings=plan/);
  await expect(nav).toBeVisible();
  await expect(settings(page).getByPlaceholder("Find a setting")).toHaveValue("");
  await page.goto(`${root}/crm/people?settings=home`); await ready(page);
  await expect(settings(page).getByRole("navigation", { name: "Settings sections" })).toBeVisible();
  await expect(home(page)).toHaveCount(0);
  await audit(page, "desktop", false);
  await page.keyboard.press("Escape");

  // ---- An admin: no Danger zone or Church network, in the list, in search or by address ----------------------------------------------------
  const admin2 = await person(browser, page, tenant, "admin");
  await admin2.page.goto(`${root}/crm/people?settings=home`); await ready(admin2.page);
  await expect(row(admin2.page, "data")).toBeVisible();
  for (const id of ["danger", "network", "plan", "billing"]) await expect(row(admin2.page, id), id).toHaveCount(0);
  await settings(admin2.page).getByRole("button", { name: "Search settings", exact: true }).click();
  for (const query of ["danger", "church network"]) {
    await admin2.page.getByPlaceholder("Find a setting").fill(query);
    await expect(admin2.page.getByText("No matching settings")).toBeVisible();
  }
  await admin2.page.goto(`${root}/crm/people?settings=data/danger`); await ready(admin2.page);
  await expect(settings(admin2.page).getByTestId("settings-back-bar")).toContainText("Data management");
  await expect(row(admin2.page, "transfer-ownership")).toHaveCount(0);
  await admin2.context.close();

  // ---- A plain member: You, reminders and Account; no Ministry group ------------------------------------------------------------------------
  const ruth = await person(browser, page, tenant, "member");
  await ruth.page.goto(`${root}/crm/people?settings=home`); await ready(ruth.page);
  await expect(home(ruth.page)).toBeVisible();
  await expect(group(ruth.page, "ministry")).toHaveCount(0);
  await expect(group(ruth.page, "identity")).toBeVisible();
  await expect(group(ruth.page, "support")).toBeVisible();
  await expect(ruth.page.locator("[data-settings-views]")).toHaveCount(0);
  await ruth.context.close();
  expect(errors).toEqual([]);
});
