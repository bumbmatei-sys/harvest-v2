import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { themeRegistry } from "../../src/lib/theme-registry";

// Studio Admin audit small fixes (1 Dec 2026): the account row shows the person's name, the menu ends above a divider, connect, appearance,
// events and the editors fit a phone. Screenshots at 390 and 1440 wide, light and dark, go to audit-shots/ (CI uploads them as an artifact).
// Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = "audit-shots";
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });

async function shots(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await settleForAxe(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${scheme} ${width} overflow`).toBe(true);
      await page.screenshot({ path: `${dir}/${name}-${width}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 1440, height: 900 });
}

test("audit fixes: name in the account row, connect, appearance, events and editors on a phone", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Avery Sample", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const base = `/workspaces/${tenant}`;

  // Events: no stray icon above the title; one solid empty state that says what the list covers.
  await page.goto(`${base}/events`);
  await expect(page.getByRole("heading", { level: 1, name: "Events" })).toBeVisible();
  await expect(page.getByText("No upcoming events")).toBeVisible();
  await expect(page.locator("main h1").locator("xpath=preceding-sibling::*")).toHaveCount(0);
  // The account row names the person, not the email address.
  const footer = page.locator('[data-sidebar="footer"]').first();
  await expect(footer.getByText("Avery Sample", { exact: true })).toBeVisible();
  await shots(page, "events");

  // Appearance: Original and the 12 Harvest Mobile themes, each with a filled miniature; Day, Night and System.
  await page.goto(`${base}/appearance`);
  await expect(page.getByRole("radiogroup", { name: "Themes" }).getByRole("radio")).toHaveCount(13);
  await expect(page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio")).toHaveCount(3);
  await expect(page.getByRole("radio", { name: "Original", exact: true })).toBeChecked();
  // Each preview is painted in its own theme's colour, not the active one's.
  const swatch = page.locator('[data-preview-brand="terracotta"] i').first();
  await expect(swatch).toBeVisible();
  const painted = (colour: string) => page.evaluate((value) => { const probe = document.createElement("span"); probe.style.color = value; document.body.append(probe); const out = getComputedStyle(probe).color; probe.remove(); return out; }, colour);
  await expect(swatch).toHaveCSS("background-color", await painted(themeRegistry.terracotta.light["--primary"]));
  await shots(page, "appearance");

  // Calendar and Email connect: full width, logo buttons, the privacy notice still on screen.
  for (const [path, testId, provider] of [["calendar", "calendar-connect", "Connect Google Calendar"], ["mail", "mail-connect", "Connect Gmail"]] as const) {
    await page.goto(`${base}/${path}`);
    // Wide screens show the ministry's own calendar until someone connects; the connect step is one quiet action in its ••• menu.
    if (path === "calendar" && unifiedNavOn) {
      const own = page.locator("[data-ministry-calendar]");
      await expect(own).toBeVisible();
      await own.getByRole("button", { name: "More" }).click();
      await page.getByRole("menuitem", { name: "Connect your calendar" }).click();
    }
    const card = page.getByTestId(testId);
    await expect(card.getByRole("button", { name: provider })).toBeVisible();
    await expect(page.getByTestId("connect-notice")).toContainText("Only you can access this connection in Harvest");
    const widths = await card.evaluate((el) => ({ card: el.getBoundingClientRect().width, content: el.parentElement!.getBoundingClientRect().width }));
    expect(widths.card).toBeGreaterThanOrEqual(widths.content - 1);
    await shots(page, `${path}-connect`);
  }

  // Docs on a phone: a long title wraps instead of being cut off; the full formatting bar is a desktop bar, and while the text is edited
  // the keyboard row (Insert, text style, indent, outdent, undo, redo, Close) sits above the keyboard with 44px controls.
  const doc = await (await post(page, `/api/workspaces/${tenant}/docs`, { title: "Sunday service plan for the whole family" })).json() as { id: string };
  await page.goto(`${base}/docs/${doc.id}`);
  await expect(page.getByLabel("Page title")).toHaveValue("Sunday service plan for the whole family");
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(page.locator("[data-docs-toolbar-bar]")).toBeHidden();
  await page.locator(".ProseMirror").click();
  const keys = page.locator('[data-docs-toolbar="keyboard"]');
  for (const name of ["Insert", "Text style", "Indent", "Outdent", "Undo", "Redo", "Close keyboard"]) await expect(keys.getByRole("button", { name, exact: true })).toBeVisible();
  expect(await keys.getByRole("button").evaluateAll((nodes) => nodes.filter((n) => (n as HTMLElement).offsetParent !== null)
    .map((n) => { const r = n.getBoundingClientRect(); return { name: n.getAttribute("aria-label") ?? "", size: Math.min(r.width, r.height) }; }).filter((b) => b.size < 44 - 0.5))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect.poll(() => page.getByLabel("Page title").evaluate((el) => (el as HTMLTextAreaElement).scrollHeight <= (el as HTMLTextAreaElement).clientHeight + 1)).toBe(true);
  await keys.getByRole("button", { name: "Close keyboard" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Underline", exact: true })).toBeVisible();
  await shots(page, "doc-editor");

  // Blog editor: the title wraps, and on a phone Publish now is in the actions menu.
  await page.goto(`${base}/blog`);
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Write an article" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/blog/[0-9a-f-]{36}$`), { timeout: 180_000 });
  await page.getByLabel("Title", { exact: true }).fill("Advent hope for every home in our neighbourhood");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.locator("[data-blog-phone-menu]").click();
  await expect(page.getByRole("menuitem", { name: "Publish now" })).toBeVisible();
  await page.keyboard.press("Escape");
  await shots(page, "blog-editor");

  // Link in bio: switches and checkboxes have a 44px tap area below 1024px.
  // On a phone the page is one screen with drawers; the radios of "Name and icons" are where the small controls are.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${base}/link-in-bio`);
  await page.locator('[data-builder-section="profile"]').click();
  const control = page.locator("#bio-icons-color");
  await expect(control).toBeVisible();
  {
    const hit = await control.evaluate((el) => { const after = getComputedStyle(el, "::after"); return { width: el.getBoundingClientRect().width - 2 * parseFloat(after.left), height: el.getBoundingClientRect().height - 2 * parseFloat(after.top) }; });
    expect(hit.width).toBeGreaterThanOrEqual(44); expect(hit.height).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press("Escape");
  await shots(page, "link-in-bio");

  expect(errors).toEqual([]);
});
