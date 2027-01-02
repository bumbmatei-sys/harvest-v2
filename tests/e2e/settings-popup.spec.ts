import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Browser, type Locator, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { openSection, tabItem, unifiedNavOn } from "./helpers/unified-nav";

// Settings pop-up (profile menu) and the regrouped sidebar. Screenshots are written only when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce" });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };

const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const sections = (page: Page) => dialog(page).getByRole("navigation", { name: "Settings sections" });
const section = (page: Page, name: string) => sections(page).getByRole("button", { name, exact: true });
const sidebarNav = (page: Page) => page.getByRole("navigation", { name: /^Ministry navigation/ });

async function ready(page: Page) { await expect(page.locator("[data-hydrated=true]")).toBeVisible(); }
// A section is ready when its own control is on screen and nothing is loading: no skeleton and no busy region.
async function sectionReady(page: Page, name: string) {
  const panel = dialog(page).locator("[data-settings-content]");
  await expect(panel.getByRole("heading", { name, level: 2, exact: true })).toBeVisible();
  const control: Record<string, Locator> = {
    Profile: panel.getByLabel("Display name"), Account: panel.getByRole("button", { name: /^Email address/ }),
    "Ministry details": panel.getByLabel("Ministry name"), Connections: panel.getByText("Social media", { exact: true }),
    "Module setup": panel.getByRole("button", { name: /^People/ }), Appearance: panel.getByRole("radiogroup", { name: "Themes" }),
  };
  await expect(control[name]).toBeVisible();
  await expect(panel.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
}
async function openFromMenu(page: Page) {
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}
async function audit(page: Page, name: string, scheme: string, kind: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${kind}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} ${kind} horizontal scroll`).toBe(true);
  if (shots) await page.screenshot({ path: `${shots}/settings-${name.toLowerCase().replace(/ /g, "-")}-${kind}-${scheme}.png`, animations: "disabled" });
}
async function member(browser: Browser, tenant: string, owner: Page, role: string) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage(), email = await signIn(page);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role } })).status()).toBe(200);
  return { context, page };
}

test("Settings pop-up: open, sections by role, keyboard, deep link, Planner entry, phone sheet, axe, sidebar regroup", async ({ page, browser }) => {
  test.setTimeout(600_000);
  if (shots) mkdirSync(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Pastor Daniel Brooks", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `settings-${randomUUID().slice(0, 8)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const community = await (await page.request.post(endpoint, { headers, data: { name: "Bible Study", slug } })).json();
  const patched = await (await page.request.patch(`${endpoint}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${endpoint}/${community.id}/publish`, { headers, data: { version: patched.version, published: true } })).ok()).toBe(true);
  await page.goto(`/communities/${slug}`);
  // Whoever created the community is already in it: the public page offers the way in, not Join (joining has its own spec).
  await page.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page.getByRole("link", { name: "Members", exact: true })).toBeVisible();

  // ---- Sidebar regroup: no Settings group, no settings rows, every built route still reachable ----------------------------------------------
  const base = `/workspaces/${tenant}`;
  await page.goto(`${base}/crm/people`); await ready(page);
  const nav = sidebarNav(page);
  if (unifiedNavOn) {
    // Unified menu: five destinations, no Settings destination or rows; Giving's rows are Manage's Finance section; the other pages are tabs.
    await expect(nav.locator("[data-nav-destination-link]")).toHaveText(["Home", "Connect", "Inbox", "Publish", "Manage"]);
    await expect(nav.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
    for (const hidden of ["CRM fields", "Pipeline settings", "Appearance", "Ministry settings", "Social accounts"]) await expect(nav.getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
    for (const shown of ["People", "Projects", "Connections"]) await expect(nav.getByRole("link", { name: shown, exact: true })).toBeVisible();
    for (const tab of ["Organizations", "Pipelines", "Imports"]) await expect(await tabItem(page, tab)).toBeVisible();
    await openSection(page, "Files");
    await expect(page).toHaveURL(`${base}/files`);
    await openSection(page, "Finance");
    await expect(page).toHaveURL(`${base}/giving/fundraising`);
    for (const row of ["Fundraising", "Ways to give"]) await expect(await tabItem(page, row)).toBeVisible();
    await openSection(page, "Connections");
    await expect(await tabItem(page, "Follow-up")).toBeVisible();
    await openSection(page, "Projects");
    await expect(page).toHaveURL(`${base}/campaigns`);
    await openSection(page, "My tasks");
    await expect(page).toHaveURL(`${base}/crm/tasks?assignee=me`);
  } else {
    for (const group of ["Office", "People", "Connect", "Ministry"]) await expect(nav.getByRole("button", { name: group, exact: true })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
    // Giving is a sidebar group since CW-10 and fundraising pledges: Ways to give and Fundraising are live rows (owners and admins, non-production).
    await expect(nav.getByRole("button", { name: "Giving", exact: true })).toBeVisible();
    for (const row of ["Ways to give", "Fundraising"]) await expect(nav.getByRole("link", { name: row, exact: true })).toBeVisible();
    for (const hidden of ["CRM fields", "Pipeline settings", "Appearance", "Ministry settings", "Social accounts"]) await expect(nav.getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
    for (const shown of ["Storage", "People", "Organizations", "Pipelines", "Tasks", "Imports", "Follow-up", "Projects"]) await expect(nav.getByRole("link", { name: shown, exact: true })).toBeVisible();
  }
  for (const path of ["/crm/settings/fields", "/crm/settings/pipelines", "/appearance", "/settings", "/social/accounts", "/files", "/campaigns", "/connect/follow-up"]) {
    const response = await page.goto(`${base}${path}`);
    expect(response?.status(), path).toBe(200);
    await ready(page);
    await expect(page.getByText(/not available|no access/i), path).toHaveCount(0);
  }

  // ---- Open from the profile menu; sections for an owner; the Profile form saves through the member-profile route ----------------------------
  await page.goto(`${base}/crm/people`); await ready(page);
  await openFromMenu(page);
  await expect(page).toHaveURL(/[?&]settings=ministry/);
  await expect(dialog(page).getByRole("tab", { name: "Ministry" })).toHaveAttribute("aria-selected", "true");
  // The side list is the phone list's own rows: the ministry's first, the person's under Personal.
  expect(await sections(page).getByRole("button").allInnerTexts()).toEqual(["Ministry details", "Church profile", "Public identity", "Branding", "Locations", "Members and access", "Invitations", "Ownership", "General preferences", "Automatic steps", "Module setup", "Connections", "Domains", "Financial preferences", "Payment connections", "Church network", "Referrals", "Plan and usage", "Billing", "Data management", "Activity and audit history", "Danger zone", "Appearance"]);
  await sectionReady(page, "Ministry details");
  await dialog(page).getByRole("tab", { name: "Personal" }).click();
  await expect(page).toHaveURL(/[?&]settings=profile/);
  await sectionReady(page, "Profile");
  await dialog(page).locator("[data-settings-content]").getByRole("button", { name: /^Community profiles/ }).click();
  await expect(dialog(page).getByLabel("Display name")).toBeVisible();
  await dialog(page).getByLabel("Display name").fill("Pastor Dan");
  await dialog(page).getByLabel("Bio").fill("Leads the Thursday Bible study.");
  await dialog(page).getByRole("button", { name: "Add link", exact: true }).click();
  await dialog(page).getByLabel("Link 1 label").fill("Church site");
  await dialog(page).getByLabel("Link 1 address").fill("https://example.org");
  await dialog(page).getByRole("radio", { name: /^Private/ }).check();
  // It saves by itself: what the server holds is the proof.
  const stored = async () => (await page.request.get(`/api/communities/${slug}/profile`)).json();
  await expect.poll(stored).toMatchObject({ displayName: "Pastor Dan", bio: "Leads the Thursday Bible study.", visibility: "private", links: [{ label: "Church site", url: "https://example.org" }] });
  await dialog(page).getByLabel("Link 1 address").fill("http://insecure.example");
  await expect(dialog(page).getByRole("alert")).toContainText("https://");
  await expect(dialog(page).getByText("Not saved yet")).toBeVisible();
  expect((await stored()).links).toEqual([{ label: "Church site", url: "https://example.org" }]);
  // With the address put right nothing is unsaved, so the pop-up does not ask before another section opens (the guard has its own spec).
  await dialog(page).getByLabel("Link 1 address").fill("https://example.org");
  await expect(dialog(page).getByText("Not saved yet")).toHaveCount(0);

  // ---- Keyboard: arrows, Home and End move between sections and open them; Escape closes and returns focus ------------------------------------
  await section(page, "Profile").focus();
  await page.keyboard.press("ArrowDown");
  await expect(section(page, "Account")).toBeFocused(); await expect(section(page, "Account")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("ArrowDown");
  await expect(section(page, "Community profiles")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("ArrowDown");
  await expect(section(page, "Appearance")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("End");
  await expect(section(page, "About Harvest")).toBeFocused(); await expect(page).toHaveURL(/[?&]settings=help(%2F|\/)soon(%2F|\/)about/);
  await page.keyboard.press("ArrowDown");
  await expect(section(page, "Profile")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(section(page, "About Harvest")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(section(page, "Profile")).toHaveAttribute("aria-current", "page"); await expect(page).toHaveURL(/[?&]settings=profile/);
  // Focus is trapped: Tab never leaves the dialog.
  for (let step = 0; step < 14; step += 1) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true); }
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/settings=/);
  await expect(page.getByRole("button", { name: "Account menu", exact: true })).toBeFocused();

  // ---- Deep link; Connections embeds the social accounts; CRM links reach the existing pages --------------------------------------------------
  await page.goto(`${base}/crm/people?settings=connections`); await ready(page);
  await expect(dialog(page)).toBeVisible();
  await expect(section(page, "Connections")).toHaveAttribute("aria-current", "page");
  await sectionReady(page, "Connections");
  await expect(dialog(page).getByText("Social media", { exact: true })).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: /^Instagram/ })).toContainText("Connect");
  await expect(dialog(page).getByRole("button", { name: "Add test account", exact: true })).toHaveCount(0);
  await section(page, "Module setup").click(); await sectionReady(page, "Module setup");
  await dialog(page).getByRole("button", { name: /^People/ }).click();
  await dialog(page).getByRole("link", { name: "Pipelines", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/crm/settings/pipelines$`));
  await expect(dialog(page)).toHaveCount(0);
  await page.goto(`${base}/crm/people?settings=nonsense`); await ready(page);
  await expect(section(page, "Profile")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");

  // ---- The Planner's ••• > Social accounts opens Connections ------------------------------------------------------------------------------------
  await page.goto(`${base}/social/planner`); await ready(page);
  await page.getByTestId("planner-header").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Social accounts", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(page).toHaveURL(/social\/planner\?settings=connections/);
  await sectionReady(page, "Connections");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("menu")).toHaveCount(0);

  // ---- Public sidebar: Social media, Newsletter, Website and Courses and products groups are live -------------------------------------------------------------------
  if (unifiedNavOn) {
    // Unified menu: the Planner is Publish's Calendar; the other Public pages are the tab rows of Content, Pages, Products, People and Connections.
    await expect(nav.getByRole("link", { name: "Calendar", exact: true }).last()).toHaveAttribute("aria-current", "page");
    await openSection(page, "Content");
    for (const tab of ["Newsletter", "Articles", "Sender"]) await expect(await tabItem(page, tab)).toBeVisible();
    // Ads are hidden until after launch.
    await expect(page.getByRole("link", { name: "Ads", exact: true })).toHaveCount(0);
    // Courses and products: live with the free catalogue (feature "catalog", on in tests, off in production).
    await openSection(page, "Products");
    for (const tab of ["Courses", "Products"]) await expect(await tabItem(page, tab)).toBeVisible();
    await openSection(page, "People");
    await expect(await tabItem(page, "Audience")).toBeVisible();
    await openSection(page, "Connections");
    await expect(await tabItem(page, "Sign-up forms")).toBeVisible();
    // Public opens the list of pages; "Your page" is an editor that takes the sidebar over with its own steps.
    await openSection(page, "Public");
    await expect(page).toHaveURL(`${base}/pages`);
    await page.locator('[data-website-row="bio"] a').click();
    await expect(page).toHaveURL(`${base}/link-in-bio`);
    await expect(page.getByRole("group", { name: "Editing Link in bio" })).toBeVisible();
    await page.goto(`${base}/social/planner`); await ready(page);
  } else {
    await page.getByRole("tab", { name: "Public", exact: true }).click();
    await expect(nav.getByRole("button", { name: "Social media", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Planner", exact: true })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Newsletter", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Newsletter", exact: true })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Website", exact: true })).toBeVisible(); // Link in bio (owners and admins)
    // Courses and products: live with the free catalogue (feature "catalog", on in tests, off in production).
    await expect(nav.getByRole("button", { name: "Courses and products", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Courses", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Products", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Audience", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Sign-up forms", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Sender", exact: true })).toBeVisible();
  }

  const PERSONAL = ["Profile", "Account", "Community profiles", "Appearance", "Notifications", "Language and region", "Calendar sync", "Privacy and permissions", "Security and devices", "Personal data", "My ministries", "Connected applications", "Help and support", "Terms and privacy", "About Harvest", "Sign out"];
  // ---- Roles: a member and a viewer see no Ministry group --------------------------------------------------------------------------------------------
  for (const role of ["admin", "member", "viewer"]) {
    const other = await member(browser, tenant, page, role);
    await other.page.goto(`${base}/crm/people?settings=connections`); await ready(other.page);
    await expect(dialog(other.page)).toBeVisible();
    const names = await sections(other.page).getByRole("button").allInnerTexts();
    expect(names, role).toEqual(role === "admin" ? ["Ministry details", "Church profile", "Public identity", "Branding", "Locations", "Members and access", "Invitations", "Ownership", "General preferences", "Automatic steps", "Module setup", "Connections", "Domains", "Financial preferences", "Payment connections", "Referrals", "Data management", "Activity and audit history", "Appearance"] : PERSONAL);
    // The non-production test credential travels only to staff: a member's page payload never carries it.
    expect((await other.page.content()).includes("harvest-test-credential"), `${role} payload carries the test credential`).toBe(role === "admin");
    if (role !== "admin") await expect(section(other.page, "Profile"), `${role} deep link falls back`).toHaveAttribute("aria-current", "page");
    await other.context.close();
  }

  // ---- Axe, no horizontal scroll and screenshots: every section, light and dark, desktop and phone ------------------------------------------------
  const session = await page.context().newCDPSession(page);
  const all: [string, string][] = [["profile", "Profile"], ["account", "Account"], ["appearance", "Appearance"], ["ministry", "Ministry details"], ["connections", "Connections"], ["modules", "Module setup"]];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [kind, width, height] of [["desktop", 1280, 900], ["phone", 360, 800]] as const) {
      await session.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
      await page.setViewportSize({ width, height });
      for (const [id, name] of all) {
        await page.goto(`${base}/crm/people?settings=${id}`); await ready(page);
        await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
        await expect(dialog(page)).toBeVisible();
        await sectionReady(page, name);
        if (kind === "phone") {
          // Phone (5 Dec 2026): a section opens full screen from the Settings list, with the round back button and no side list or tab row.
          const box = await dialog(page).boundingBox();
          expect(Math.round(box!.width), `${name} sheet width`).toBe(360); expect(Math.round(box!.height), `${name} sheet height`).toBe(800);
          await expect(sections(page)).toHaveCount(0);
          expect((await dialog(page).getByRole("button", { name: "Back to settings", exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        await audit(page, name, scheme, kind);
      }
    }
  }
  await session.send("Emulation.clearDeviceMetricsOverride");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 800 });

  // ---- Phone: open from the profile menu behind the phone menu's avatar ----------------------------------------------------------------------
  await page.goto(`${base}/crm/people`); await ready(page);
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: /^Settings/ }).click(); // the phone account sheet
  await expect(dialog(page)).toBeVisible();
  await expect(page).toHaveURL(/[?&]settings=home/);
  await dialog(page).getByRole("tab", { name: "Personal" }).click();
  await dialog(page).locator('[data-settings-row="profile"]').click();
  await sectionReady(page, "Profile");
  await dialog(page).getByRole("button", { name: "Back to settings", exact: true }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

// Closing and reopening faster than the router renders: the pop-up must open on the section the URL names, never stay closed.
test("Settings pop-up: Escape then an immediate reopen on a slow renderer opens the named section", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people?settings=modules`); await ready(page);
  await expect(section(page, "Module setup")).toHaveAttribute("aria-current", "page");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 8 });
  try {
    for (let round = 0; round < 3; round += 1) {
      // The profile menu's opener: Escape, then Account menu and Settings straight away.
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Account menu", exact: true }).click();
      await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
      await expect(dialog(page), `menu round ${round}`).toBeVisible();
      await expect(section(page, "Ministry details")).toHaveAttribute("aria-current", "page");
      await expect(page).toHaveURL(/[?&]settings=ministry/);
      await section(page, "Module setup").click();
      await expect(page).toHaveURL(/[?&]settings=modules/);
      // The tightest case: the opener's URL write lands in the same task as the close, before the router has rendered either.
      await page.evaluate(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        const url = new URL(window.location.href);
        url.searchParams.set("settings", "connections");
        window.history.replaceState(null, "", url);
      });
      await expect(dialog(page), `same-task round ${round}`).toBeVisible();
      await expect(section(page, "Connections")).toHaveAttribute("aria-current", "page");
      await expect(page).toHaveURL(/[?&]settings=connections/);
      await section(page, "Module setup").click();
      await expect(page).toHaveURL(/[?&]settings=modules/);
    }
  } finally { await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); }
});

test("Settings pop-up: asked for again while the close is still going back, it opens", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`); await ready(page);
  const settings = async () => {
    await page.getByRole("button", { name: "Account menu", exact: true }).click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  };
  await settings();
  await expect(dialog(page)).toBeVisible();
  // A browser can take a while to go back. Here the step back that closes the pop-up lands only after Settings has been asked for again.
  await page.evaluate(() => {
    const go = window.history.go.bind(window.history);
    window.history.go = (delta?: number) => { window.history.go = go; setTimeout(() => go(delta), 3_000); };
  });
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await settings();
  await expect(dialog(page)).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/[?&]settings=ministry/);
  // And Back still closes it, onto the page underneath.
  await page.goBack();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm\/people$/);
});
