import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The phone top bar of the founder's navigation reference (19 Dec 2026): Home = ministry mark, name and a chevron, bell, avatar, then the search pill and the customize button;
// every other screen = its title, bell and avatar, with a chevron only when the app has two or more pages (the page picker). Home's title is the ministry's picture and name, not a button; switching is in the account sheet behind the avatar.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = `${process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav"}/r1`;
const headers = { origin };
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function checks(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode); await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
/** The page behind a sheet is dimmed like the reference: #000 at 60% with a 3px blur, the same overlay for every phone sheet. */
async function dimmed(page: Page, selector = "[data-slot='sheet-overlay']") {
  const style = await page.locator(selector).last().evaluate((node) => { const css = getComputedStyle(node); return { background: css.backgroundColor, filter: css.backdropFilter }; });
  expect(style.background, "overlay background").toBe("rgba(0, 0, 0, 0.6)");
  expect(style.filter, "overlay backdrop-filter").toBe("blur(3px)");
}
const small = (page: Page, scope: string) => page.locator(`${scope} :is(a, button)`).evaluateAll((nodes) => nodes.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && (b.height < 43.5 || b.width < 43.5) && getComputedStyle(n).visibility !== "hidden"; }).map((n) => (n.getAttribute("aria-label") ?? n.textContent ?? "").slice(0, 30)));

test("phone header: Home identity, search and customize; a tool's title and page picker; the switcher and account sheets", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  // Home: ministry picture and name, no chevron, bell and avatar, the search pill and the customize button; no page picker and no big title.
  const row = page.locator("[data-phone-header-row]");
  await expect(row.locator("[data-phone-destination]")).toHaveText("Grace Community Church");
  await expect(page.locator("[data-phone-search-row] [data-phone-search]")).toBeVisible();
  await expect(page.locator("[data-phone-customize]")).toBeVisible();
  await expect(page.locator("[data-phone-page-sheet]")).toHaveCount(0);
  // No big title: the Home heading is there for screen readers only (a 1px box), so nothing of it is drawn.
  const title = page.getByRole("heading", { level: 1, name: "Home" });
  await expect(title).toHaveCount(1);
  expect((await title.boundingBox())?.height ?? 0).toBeLessThanOrEqual(1);
  expect(await small(page, "[data-shell-header]")).toEqual([]);
  await checks(page, "header-home");

  // Home's title is not a button; the switcher is behind the picture (founder, 26 Dec 2026).
  await expect(row.locator("button[data-phone-identity]")).toHaveCount(0);
  await expect(row.locator("[data-phone-identity] svg")).toHaveCount(0);
  const openSwitcher = async (on: typeof page) => { await on.locator("[data-phone-account]").click(); await on.locator("[data-phone-account-sheet]").getByRole("button", { name: /^Switch account/ }).click(); };
  // The switcher sheet: Personal, the ministries with the current one checked; an owner is not offered another ministry.
  await openSwitcher(page);
  const switcher = page.locator("[data-phone-switcher]");
  await expect(switcher.getByRole("heading", { name: "Switch account" })).toBeVisible();
  await dimmed(page);
  await expect(switcher.getByRole("link", { name: /Personal · Free/ })).toHaveAttribute("href", "/account/welcome");
  await expect(switcher.getByRole("link", { name: /Grace Community Church/ })).toHaveAttribute("aria-current", "true");
  await expect(switcher.getByRole("link", { name: /Start|Create/ })).toHaveCount(0);
  await expect(switcher.getByText("One account · Two experiences")).toBeVisible();
  // A ministry without a picture shows its initials; the title is centred beside the round close button.
  await expect(switcher.locator("[data-ministry-mark]").first()).toHaveText("GC");
  const box = async (locator: ReturnType<typeof page.locator>) => (await locator.boundingBox())!;
  const sheetBox = await box(switcher), titleBox = await box(switcher.getByRole("heading", { name: "Switch account" }));
  expect(Math.abs(titleBox.x + titleBox.width / 2 - (sheetBox.x + sheetBox.width / 2))).toBeLessThan(2);
  expect(await small(page, "[data-phone-switcher]")).toEqual([]);
  await checks(page, "switcher");
  await page.keyboard.press("Escape");
  await expect(switcher).toHaveCount(0);

  // The account sheet: identity, and rows that open real screens (Settings opens the real Settings, Notifications the notifications screen).
  await row.locator("[data-phone-account]").click();
  const account = page.locator("[data-phone-account-sheet]");
  await expect(account.locator("[data-account-identity]")).toContainText("Paul Grant");
  await dimmed(page);
  expect((await account.locator("[data-account-identity] span").first().boundingBox())!.width).toBe(48);
  await expect(row.locator("[data-phone-account] [data-online]")).toBeVisible();
  for (const name of ["Switch account", "Settings", "Customize Home", "Notifications", "Help and support", "Sign out"]) await expect(account.getByRole(name === "Help and support" ? "link" : "button", { name: new RegExp(`^${name}`) })).toBeVisible();
  expect(await small(page, "[data-phone-account-sheet]")).toEqual([]);
  await checks(page, "account-sheet");
  await account.getByRole("button", { name: /^Switch account/ }).click();
  await expect(switcher).toBeVisible();
  // The phone's back gesture closes the drawer and stays on the screen.
  const here = page.url();
  await page.goBack();
  await expect(switcher).toHaveCount(0);
  expect(page.url()).toBe(here);
  await page.keyboard.press("Escape");
  await row.locator("[data-phone-account]").click();
  await account.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page.locator("[data-phone-notifications-page]")).toBeVisible();
  await page.keyboard.press("Escape");
  await row.locator("[data-phone-account]").click();
  await account.getByRole("button", { name: /^Settings/ }).click();
  await expect(page.getByRole("dialog").filter({ hasText: /Settings/ }).first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Customize Home opens R2's real sheet: from the account sheet on Home, from the customize button, and from another screen (it goes to Home with the sheet open).
  await row.locator("[data-phone-account]").click();
  await account.getByRole("button", { name: /^Customize Home/ }).click();
  await expect(page.getByRole("dialog", { name: "Customize Home" })).toBeVisible();
  await dimmed(page);
  await page.keyboard.press("Escape");
  await page.locator("[data-phone-customize]").click();
  await expect(page.getByRole("dialog", { name: "Customize Home" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(`${root}/crm/people`);
  await row.locator("[data-phone-account]").click();
  await account.getByRole("button", { name: /^Customize Home/ }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/home\\?customize=1`));
  await expect(page.getByRole("dialog", { name: "Customize Home" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(`${root}/home`);

  // A tool with several pages: its title with the chevron and the page picker under it.
  await page.goto(`${root}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(row.locator("[data-phone-destination]")).toHaveText("People");
  await row.locator("[data-phone-identity]").click();
  const picker = page.locator("[data-phone-page-sheet]");
  await expect(picker.getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
  await expect(picker.getByRole("link", { name: "Organizations" })).toBeVisible();
  await expect(page.locator("[data-phone-search-row]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-phone-page-sheet]")).toHaveCount(0);
  expect(await small(page, "[data-phone-header-row]")).toEqual([]);
  await checks(page, "header-people");
});

test("personal phone header: Personal ▾ on Home, a tool's title and page picker, the switcher with Personal checked", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  // Synthetic unread notices for the bell's dot.
  await page.route("**/api/account/notifications/unread", (route) => route.fulfill({ json: { unread: 2 } }));
  await page.goto("/account/welcome");
  const row = page.locator("[data-phone-header-row]");
  await expect(row.locator("[data-phone-destination]")).toHaveText("Personal");
  // Home shows a plain "Personal" title on the left and the gradient avatar with the online dot on the right, which opens "Your account". Beside it the bell with its
  // count and dot, and in the dock the Discover magnifier and the Connect chat bubble.
  await expect(row.locator("button[data-phone-identity]")).toHaveCount(0);
  await expect(row.locator("[data-phone-account] [data-online]")).toBeVisible();
  await expect(row.getByRole("button", { name: "Notifications, 2 unread" }).locator("[data-unread-dot]")).toBeVisible();
  expect(await row.locator("[data-phone-account] span[aria-hidden='true']").first().evaluate((node) => getComputedStyle(node).backgroundImage)).toContain("linear-gradient");
  // The customize button beside the search pill opens the personal Home's own Customize sheet.
  await page.locator("[data-phone-customize]").click();
  await expect(page.getByRole("dialog", { name: "Customize Home" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Each tab is named, draws a visible icon, and the two drawings differ; which drawing each is, the unit test on the app map holds.
  const tabs = page.locator("[data-phone-tabs]"), discover = tabs.getByRole("link", { name: "Discover" }).locator("svg"), connect = tabs.getByRole("link", { name: "Connect" }).locator("svg");
  await expect(discover).toBeVisible();
  await expect(connect).toBeVisible();
  expect(await discover.innerHTML()).not.toBe(await connect.innerHTML());
  await expect(page.locator("[data-phone-search-row] [data-phone-search]")).toBeVisible();
  await expect(page.locator("[data-phone-page-sheet]")).toHaveCount(0);
  expect(await small(page, "[data-free-phone-header]")).toEqual([]);
  await checks(page, "personal-header-home");
  await row.locator("[data-phone-account]").click();
  const switcher = page.locator("[data-phone-account-sheet]");
  await expect(switcher.locator("[data-account-identity]")).toHaveAttribute("aria-current", "true");
  await expect(switcher.locator("[data-account-identity]")).toContainText("Paul Grant");
  // A user with no ministry is offered "Start a ministry", and its Plus is white on the navy tile in both themes (the tile's own foreground token).
  const start = switcher.getByRole("link", { name: /Start a ministry/ });
  await expect(start).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect(await start.locator("svg").first().evaluate((node) => getComputedStyle(node).color), `${mode} plus colour`).toBe("rgb(255, 255, 255)");
  }
  await scheme(page, "light");
  await checks(page, "personal-switcher");
  await page.keyboard.press("Escape");
  await page.goto("/discover");
  await expect(row.locator("[data-phone-destination]")).toHaveText("Discover");
  // Discover shows a plain title with no page picker.
  await expect(row.locator("button[data-phone-identity]")).toHaveCount(0);
  await expect(page.locator("[data-phone-page-sheet]")).toHaveCount(0);
});

test("phone header measurements, unread dots and the page pickers on Money and Store", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  // Synthetic unread state: three notices for the bell and unread messages for the dock's Inbox (fetched after hydration).
  await page.route("**/api/workspaces/*/notifications", (route) => route.request().method() === "GET"
    ? route.fulfill({ json: { items: [], unread: 3 } }) : route.continue());
  await page.route("**/api/workspaces/*/home/unread", (route) => route.fulfill({ json: { unread: true } }));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  // Every control of the header rows is 44px: the identity (mark and title), bell, avatar, search pill and customize.
  expect(await small(page, "[data-phone-header-row]")).toEqual([]);
  expect(await small(page, "[data-phone-search-row]")).toEqual([]);
  const identity = (await page.locator("[data-phone-identity]").boundingBox())!;
  expect(identity.height).toBeGreaterThanOrEqual(43.5);
  // The bell: its name carries the count and it shows the unread dot.
  const bell = page.getByRole("button", { name: "Notifications, 3 unread" });
  await expect(bell).toBeVisible();
  await expect(bell.locator("[data-unread-dot]")).toBeVisible();
  // The dock's Inbox shows its dot once the read comes back.
  await expect(page.locator("[data-phone-tabs] [data-phone-tab='inbox'] [data-unread-dot]")).toBeVisible();
  expect(await small(page, "[data-phone-tabs]")).toEqual([]);

  // The page picker on Money (Finance, Project budget) and Store (Dashboard, Your access; Analytics is its own Reports app in the compact model), with the open page current.
  const picker = page.locator("[data-phone-page-sheet]"), openPicker = async () => { await page.locator("[data-phone-identity]").click(); await expect(picker).toBeVisible(); };
  await page.goto(`${root}/giving/ledger`);
  await openPicker();
  await expect(picker.getByRole("link", { name: "Finance", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(picker.getByRole("link", { name: "Project budget", exact: true })).toBeVisible();
  await page.goto(`${root}/giving/ledger/budget`);
  await openPicker();
  await expect(picker.getByRole("link", { name: "Project budget", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto(`${root}/store`);
  await openPicker();
  await expect(picker.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(picker.getByRole("link", { name: "Your access", exact: true })).toBeVisible();
  await page.goto(`${root}/store/access`);
  await openPicker();
  await expect(picker.getByRole("link", { name: "Your access", exact: true })).toHaveAttribute("aria-current", "page");
  expect((await picker.getByRole("link").first().boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
});

test("a one-page app's title is plain text; Home, a many-page app and the tools of one drawer tile keep theirs, and switching stays behind the picture", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const row = page.locator("[data-phone-header-row]"), identity = row.locator("[data-phone-identity]"), switcher = page.locator("[data-phone-switcher]");
  const titles: Record<string, { y: number; size: string; x: number }> = {};
  for (const [name, path, title] of [["tasks", "crm/tasks", "Tasks"], ["projects", "campaigns", "Projects"], ["browser", "browser", "Browser"], ["giving", "giving/fundraising", "Giving"], ["home", "home", "Grace Community Church"]] as const) {
    await page.goto(`${root}/${path}`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const words = row.locator("[data-phone-destination]");
    await expect(words).not.toBeEmpty();
    if (name !== "giving") await expect(words).toHaveText(title);
    const box = (await words.boundingBox())!;
    const whole = (await identity.boundingBox())!;
    titles[name] = { x: Math.round(whole.x + whole.width / 2), y: box.y + box.height / 2, size: await words.evaluate((node) => getComputedStyle(node).fontSize) };
    // Tasks and Projects share the Workspace tile, so their titles list its tools; Browser stands alone.
    const onePage = name === "browser", plain = onePage || name === "home";
    // One page: no button, no arrow, nothing for a screen reader to press, and pressing the words opens nothing.
    await expect(row.locator("button[data-phone-identity]")).toHaveCount(plain ? 0 : 1);
    await expect(identity.locator("span.sr-only")).toHaveCount(plain ? 0 : 1);
    await expect(identity.locator("svg")).toHaveCount(plain ? 0 : 1);
    if (onePage) {
      await words.click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // Switching ministry and the personal app: behind the picture.
      await row.locator("[data-phone-account]").click();
      await page.locator("[data-phone-account-sheet]").getByRole("button", { name: /^Switch account/ }).click();
      await expect(switcher.getByRole("link", { name: /Personal · Free/ })).toHaveAttribute("href", "/account/welcome");
      await page.keyboard.press("Escape");
      await expect(switcher).toHaveCount(0);
    }
    expect(await small(page, "[data-phone-header-row]")).toEqual([]);
    await checks(page, `title-${name}`);
  }
  // Same middle, height and size, button or not (the titles are centred since 31 December 2026).
  expect(titles.tasks).toEqual(titles.giving);
  expect(titles.projects).toEqual(titles.giving);
  expect(titles.browser).toEqual(titles.giving);

  // Home names the ministry with no square beside it (founder, 31 Dec 2026); its picture stands in the switcher as soon as it has one.
  await page.goto(`${root}/home`);
  await expect(identity.locator("[data-ministry-mark]")).toHaveCount(0);
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#2563eb" } }).png().toBuffer();
  const created = await (await page.request.post(`/api/workspaces/${tenant}/files`, { headers, data: { name: "logo.png", mime: "image/png", size: png.length, checksum: createHash("sha256").update(png).digest("hex"), visibility: "private" } })).json() as { file: { id: string }; upload: { url: string; headers: Record<string, string> } };
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: png })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/files/${created.file.id}/confirm`, { headers })).status()).toBe(200);
  const version = (await (await page.request.get(`/api/workspaces/${tenant}/profile`)).json() as { version: number }).version;
  expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version, fields: { logo: { value: created.file.id, visibility: "public" } } } })).status()).toBe(200);
  await page.reload();
  await checks(page, "title-home-picture");
  await row.locator("[data-phone-account]").click();
  await page.locator("[data-phone-account-sheet]").getByRole("button", { name: /^Switch account/ }).click();
  const mark = switcher.locator("[data-ministry-mark] img");
  await expect(mark).toHaveAttribute("src", `/api/workspaces/${tenant}/profile/images/logo?v=${created.file.id}`);
  await expect.poll(() => mark.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
});

test("desktop is unchanged at 1280: no phone header or dock, the sidebar as before", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(page.locator("[data-phone-header-row]")).toBeHidden();
  await expect(page.locator("[data-phone-search-row]")).toBeHidden();
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await expect(page.getByRole("navigation", { name: /^Ministry navigation/ })).toBeVisible();
});

test("Start a ministry: hidden for an owner, shown for a member who owns no ministry", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const openSwitcher = async (on: typeof page) => { await on.locator("[data-phone-account]").click(); await on.locator("[data-phone-account-sheet]").getByRole("button", { name: /^Switch account/ }).click(); };
  await openSwitcher(page);
  await expect(page.locator("[data-phone-switcher]").getByRole("link", { name: /Start a ministry/ })).toHaveCount(0);

  // A member of that ministry who owns none of their own is offered one.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const member = await context.newPage(), email = await signIn(member, `member-${Date.now()}@example.invalid`);
  const invite = await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role: "member", grants: {} } });
  expect(invite.status()).toBe(201);
  await member.goto((await invite.json()).acceptUrl);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member.getByRole("heading", { name: "You joined" })).toBeVisible();
  await member.goto(`/workspaces/${tenant}/home`);
  await expect(member.locator("[data-hydrated=true]")).toBeVisible();
  await openSwitcher(member);
  const switcher = member.locator("[data-phone-switcher]");
  await expect(switcher.getByRole("link", { name: /Grace Community Church/ })).toHaveAttribute("aria-current", "true");
  await expect(switcher.getByRole("link", { name: /Start a ministry/ })).toBeVisible();
  await context.close();
});
