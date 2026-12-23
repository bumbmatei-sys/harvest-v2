import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Office Browser: tabs (Ctrl/Cmd+T, Ctrl/Cmd+W, +, ×), the address bar's validation, a local page served by this test server (under another origin) in the sandboxed frame, Harvest's own origin never framed,
// the blocked card for a site that never loads (a synthetic host whose request is held open by the test; nothing leaves the machine), back and forward,
// bookmarks (add, rename, remove, kept across a reload), the notice dismissal kept on the server, the phone tab switcher, and axe, no sideways scroll
// and 44px phone targets at 1280, 768 and 390 in light and dark.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
// The local page is served by this test server under another origin (localhost instead of 127.0.0.1): Harvest's own origin is never framed.
const localOrigin = origin.replace("127.0.0.1", "localhost");
const local = `${localOrigin}/offline.html`;
const blockedHost = "blocked-site.example.invalid";

async function ministry(page: Page, name: string) {
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name, audience: "church" } });
  expect(response.status()).toBe(201);
  return (await response.json()).tenantId as string;
}
async function enter(page: Page, address: string) {
  const field = page.getByTestId("browser-address-input");
  await field.fill(address);
  await field.press("Enter");
}

/**
 * axe (WCAG 2.2 AA, the site inside the frame excluded: it is not Harvest's page), no sideways scroll and 44px phone targets, in both schemes at each
 * width. The scheme applies on load, so each scheme reloads the page and `restore` rebuilds the scene (open tabs live only in page state).
 */
const allWidths = [[1280, 900], [768, 900], [390, 844]] as const;
async function audit(page: Page, name: string, restore: () => Promise<void>, widths: readonly (readonly [number, number])[] = allWidths) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: widths[0][0], height: widths[0][1] });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await restore();
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude("[data-testid=browser-frame]").analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${scheme} ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${scheme} ${width} overflow`).toBe(true);
      if (width < 1024) expect(await smallTouchTargets(page, { scope: "[data-testid=office-browser]" }), `${name} ${scheme} ${width} targets`).toEqual([]);
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
}

test("office browser: tabs, address bar, local page, blocked card, history, bookmarks, notice and phone switcher", async ({ page, browser }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The blocked site: its request is held open, so the frame never loads (the screen cannot tell a refused frame from a slow one).
  await page.context().route(`**://${blockedHost}/**`, () => undefined);
  await signIn(page);
  const tenant = await ministry(page, "Grace Community Church");
  const screen = `/workspaces/${tenant}/browser`, api = `/api/workspaces/${tenant}/office`;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(screen);
  // No visible title: the h1 is for screen readers only, and the tabs sit at the top with the notice under them.
  await expect(page.getByRole("heading", { level: 1, name: "Browser" })).toHaveClass(/\bsr-only\b/);
  const stripBox = await page.getByTestId("browser-tab-strip").boundingBox(), noticeBox = await page.getByTestId("browser-notice").boundingBox();
  expect(stripBox && noticeBox && stripBox.y < noticeBox.y).toBe(true);
  await expect(page.getByTestId("browser-notice")).toContainText("Some sites refuse to open inside Harvest and open in a new tab instead.");
  const tabs = page.getByTestId("browser-tab");
  await expect(tabs).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Open a website" })).toBeVisible();

  // ---- Address bar: only web addresses, no search -----------------------------------------------------------------------------------------------
  for (const bad of ["hello there", "javascript:alert(1)", "ftp://example.org"]) {
    await enter(page, bad);
    await expect(page.getByTestId("browser-address-error")).toHaveText("Enter a web address");
  }
  await expect(page.getByTestId("browser-frame")).toHaveCount(0);

  // ---- A local page in the sandboxed frame ------------------------------------------------------------------------------------------------------
  await enter(page, local);
  await expect(page.getByTestId("browser-address-error")).toHaveCount(0);
  const frame = page.getByTestId("browser-frame");
  await expect(frame).toHaveAttribute("data-state", "loaded");
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-forms allow-popups allow-same-origin");
  await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(frame).toHaveAttribute("src", local);
  await expect(page.frameLocator("[data-testid=browser-frame]").locator("body")).not.toBeEmpty();
  await expect(tabs.first()).toContainText(new URL(localOrigin).host);
  // The field never repeats the scheme: an http address is shown whole, without the https:// prefix.
  await expect(page.getByTestId("browser-address-scheme")).toHaveCount(0);
  await expect(page.getByTestId("browser-address-input")).toHaveValue(local);
  await expect(page.getByTestId("browser-back")).toBeDisabled();

  // ---- Harvest's own origin is never framed: the card offers it in a new tab at once ----------------------------------------------------------------
  await page.getByTestId("browser-new-tab").click();
  await enter(page, `${origin}/offline.html`);
  const own = page.locator("[data-reason=same-origin]");
  await expect(own.getByTestId("browser-blocked")).toBeVisible();
  await expect(own.getByRole("link", { name: "Open in a new tab" })).toHaveAttribute("href", `${origin}/offline.html`);
  await expect(page.getByTestId("browser-frame")).toHaveCount(1);
  await tabs.nth(1).getByTestId("browser-tab-close").click();
  await expect(tabs).toHaveCount(1);

  // ---- A site that never loads shows the blocked card; back and forward walk this tab's own history ---------------------------------------------
  await enter(page, blockedHost);
  await expect(page.getByTestId("browser-address-input")).toHaveValue(`${blockedHost}/`);
  await expect(page.getByTestId("browser-address-scheme")).toHaveText("https://");
  const blocked = page.getByTestId("browser-blocked");
  await expect(blocked).toBeVisible({ timeout: 20_000 });
  await expect(blocked.getByRole("heading", { name: "This site can't be shown here" })).toBeVisible();
  const external = blocked.getByRole("link", { name: "Open in a new tab" });
  await expect(external).toHaveAttribute("href", `https://${blockedHost}/`);
  await expect(external).toHaveAttribute("target", "_blank");
  await expect(external).toHaveAttribute("rel", "noopener noreferrer");
  await page.getByTestId("browser-more").click();
  await expect(page.getByRole("menuitem", { name: "Open in a new tab" })).toHaveAttribute("href", `https://${blockedHost}/`);
  await page.keyboard.press("Escape");
  await page.getByTestId("browser-back").click();
  await expect(page.getByTestId("browser-frame")).toHaveAttribute("data-state", "loaded");
  await expect(page.getByTestId("browser-address-input")).toHaveValue(local);
  await expect(page.getByTestId("browser-forward")).toBeEnabled();
  await page.getByTestId("browser-forward").click();
  await expect(page.getByTestId("browser-address-input")).toHaveValue(`${blockedHost}/`);
  await page.getByTestId("browser-back").click();
  await page.getByTestId("browser-reload").click();
  await expect(page.getByTestId("browser-frame")).toHaveAttribute("data-state", "loaded");

  // ---- Tabs: Ctrl+T, +, × and Ctrl+W; at least one tab stays open ---------------------------------------------------------------------------
  await page.getByTestId("browser-address-input").blur();
  await page.keyboard.press("Control+t");
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute("data-state", "active");
  await page.getByTestId("browser-new-tab").click();
  await expect(tabs).toHaveCount(3);
  await tabs.nth(2).getByTestId("browser-tab-close").click();
  await expect(tabs).toHaveCount(2);
  await page.keyboard.press("Control+w");
  await expect(tabs).toHaveCount(1);
  await expect(page.getByTestId("browser-frame")).toHaveAttribute("data-state", "loaded");

  // ---- Audit with the notice, the tab strip and a loaded page -------------------------------------------------------------------------------
  await audit(page, "loaded", async () => { await enter(page, local); await expect(page.getByTestId("browser-frame")).toHaveAttribute("data-state", "loaded"); });
  await enter(page, local);
  await expect(page.getByTestId("browser-frame")).toHaveAttribute("data-state", "loaded");

  // ---- Bookmarks: add with the star, rename, kept across a reload, remove -----------------------------------------------------------------------
  const star = page.getByTestId("browser-star");
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("browser-bookmarks").click();
  const menu = page.getByTestId("browser-bookmarks-menu");
  await expect(menu.getByTestId("browser-bookmark")).toHaveCount(1);
  await expect(menu.getByTestId("browser-bookmark-title")).toHaveText(new URL(localOrigin).host);
  await menu.getByTestId("browser-bookmark-more").click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await menu.getByTestId("browser-bookmark-rename").fill("Offline page");
  await menu.getByRole("button", { name: "Save" }).click();
  await expect(menu.getByTestId("browser-bookmark-title")).toHaveText("Offline page");
  await audit(page, "bookmarks", async () => { await page.getByTestId("browser-bookmarks").click(); await expect(menu.getByTestId("browser-bookmark-title")).toHaveText("Offline page"); });
  await page.reload();
  await page.getByTestId("browser-bookmarks").click();
  await expect(menu.getByTestId("browser-bookmark-title")).toHaveText("Offline page");
  await menu.getByRole("button", { name: "Open Offline page" }).click();
  await expect(page.getByTestId("browser-frame")).toHaveAttribute("data-state", "loaded");
  await expect(page.getByTestId("browser-star")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("browser-bookmarks").click();
  await menu.getByTestId("browser-bookmark-more").click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(menu.getByRole("heading", { name: "No bookmarks yet" }).or(menu.getByText("No bookmarks yet"))).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("browser-star")).toHaveAttribute("aria-pressed", "false");
  expect((await (await page.request.get(`${api}/bookmarks`)).json()).bookmarks).toEqual([]);

  // ---- Blocked card audit ------------------------------------------------------------------------------------------------------------------------
  await enter(page, blockedHost);
  await expect(page.getByTestId("browser-blocked")).toBeVisible({ timeout: 20_000 });
  await audit(page, "blocked", async () => { await enter(page, blockedHost); await expect(page.getByTestId("browser-blocked")).toBeVisible({ timeout: 20_000 }); });

  // ---- Phone: one tab at a time, the tab-count button opens the full-screen switcher -----------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("browser-tab-strip")).toBeHidden();
  const count = page.getByTestId("browser-tab-count");
  await expect(count).toHaveAccessibleName("1 tab, show tabs");
  await count.click();
  const switcher = page.getByTestId("browser-tab-switcher");
  await expect(switcher).toBeVisible();
  await switcher.getByTestId("browser-switcher-new").click();
  await expect(count).toHaveAccessibleName("2 tabs, show tabs");
  await expect(page.getByRole("heading", { name: "Open a website" })).toBeVisible();
  await count.click();
  await expect(switcher.getByTestId("browser-switcher-tab")).toHaveCount(2);
  const box = await switcher.boundingBox();
  // The shared drawer: the full width, four fifths of the screen.
  expect(box && Math.round(box.width) === 390 && Math.abs(box.height - 844 * 0.8) < 2).toBe(true);
  await audit(page, "switcher", async () => {
    await count.click(); await switcher.getByTestId("browser-switcher-new").click(); await count.click();
    await expect(switcher.getByTestId("browser-switcher-tab")).toHaveCount(2);
  }, [[390, 844], [768, 900]]);
  await page.setViewportSize({ width: 390, height: 844 });
  await switcher.getByTestId("browser-switcher-close").first().click();
  await expect(switcher.getByTestId("browser-switcher-tab")).toHaveCount(1);
  await switcher.getByTestId("browser-switcher-tab").getByRole("button").first().click();
  await expect(switcher).toBeHidden();
  await expect(count).toHaveAccessibleName("1 tab, show tabs");

  // ---- Notice: dismissed once, gone after a reload -----------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByTestId("browser-notice-dismiss").click();
  await expect(page.getByTestId("browser-notice")).toHaveCount(0);
  await expect.poll(async () => (await (await page.request.get(`${api}/bookmarks`)).json()).noticeDismissed).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Browser" })).toBeAttached();
  await expect(page.getByTestId("browser-notice")).toHaveCount(0);

  // ---- Another person, not a member of this ministry: the neutral 404 -------------------------------------------------------------------------
  const other = await browser.newContext({ baseURL: origin });
  const stranger = await other.newPage();
  await signIn(stranger);
  expect((await stranger.request.get(`${api}/bookmarks`)).status()).toBe(404);
  expect((await stranger.request.post(`${api}/bookmarks`, { headers: { origin }, data: { url: "example.org" } })).status()).toBe(404);
  await other.close();
  expect(errors).toEqual([]);
});
