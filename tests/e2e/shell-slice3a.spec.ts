import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as playwrightExpect, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn, origin } from "./helpers/session";

// Shell slice 3a: the editing sidebar, on the article editor (courses and products, and before them communities, have their own one-screen builders). Behind HARVEST_SHELL_MODES. Flag-off parity runs this file with HARVEST_SHELL_MODES=disabled.
const expect = playwrightExpect.configure({ timeout: 15_000 });
const evidence = "docs/screenshots/shell-slice3a";
const off = process.env.HARVEST_SHELL_MODES === "disabled";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

async function setup(page: Page) {
  await signIn(page);
  const ministry = await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Grace Church" } });
  expect(ministry.status()).toBe(201);
  const tenant = (await ministry.json()).tenantId as string;
  const created = await page.request.post(`/api/workspaces/${tenant}/blog/posts`, { headers: { origin }, data: {}, timeout: 120_000 });
  expect(created.status(), await created.text()).toBeLessThan(300);
  const { id, version } = (await created.json()) as { id: string; version: number };
  const titled = await page.request.put(`/api/workspaces/${tenant}/blog/posts/${id}`, { headers: { origin }, data: { version, title: "Grace Bible Study", slug: `grace-${randomUUID().slice(0, 8)}`,
    excerpt: null, seoTitle: null, seoDescription: null, coverFileId: null, shareFileId: null, harvestPage: true }, timeout: 120_000 });
  expect(titled.status(), await titled.text()).toBe(200);
  return { tenant, id, url: `/workspaces/${tenant}/blog/${id}` };
}
async function member(browser: Browser, owner: Page, tenant: string, role: string) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const email = await signIn(page);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role } })).status()).toBe(200);
  return { context, page };
}
async function setColorMode(page: Page, mode: string, url: string) {
  await page.goto(url);
  await page.evaluate((value) => localStorage.setItem("harvest-color-mode", value), mode);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
}
const axe = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const sidebar = (page: Page) => page.getByRole("group", { name: /^Editing / });
const steps = (page: Page) => page.getByRole("navigation", { name: "Steps" });

test("flag off: the editor keeps its in-page step list and the single sidebar", async ({ page }) => {
  test.skip(!off, "parity run uses HARVEST_SHELL_MODES=disabled");
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { url } = await setup(page);
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Grace Bible Study", level: 1 })).toBeVisible();
  await expect(page.locator("[data-shell-editing]")).toHaveCount(0);
  await expect(page.locator("[data-editor-hosted]")).toHaveCount(0);
  await expect(page.locator("main").getByRole("navigation", { name: "Steps" })).toBeVisible();
});

test("editing sidebar: swap, steps, back link, mode switcher and preview", async ({ page }) => {
  test.skip(off, "flag off");
  test.setTimeout(240_000);
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  const { tenant, url } = await setup(page);
  await page.goto(`/workspaces/${tenant}/blog`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  // The list page has the navigation sidebar.
  await expect(page.locator("[data-shell-editing]")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: /^Ministry navigation/ })).toBeVisible();
  await page.goto(url);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  // Editing state: the whole sidebar is replaced (back arrow on top; no logo row or mode switcher).
  const side = sidebar(page);
  await expect(side).toBeVisible();
  await expect(side).toHaveAccessibleName("Editing Grace Bible Study");
  await expect(page.getByRole("navigation", { name: /^Ministry navigation/ })).toHaveCount(0);
  await expect(page.getByRole("tablist", { name: "Menu mode" })).toHaveCount(0);
  const back = side.getByRole("link", { name: "Back to Articles", exact: true });
  await expect(back).toHaveAttribute("href", `/workspaces/${tenant}/blog`);
  await expect(side.locator("[data-editor-title]")).toHaveText("Grace Bible Study");
  await expect(side.locator("[data-editor-status]")).toHaveText("Draft");
  await expect(side.getByText("Article", { exact: true })).toBeVisible();
  // No Open page link until the course is published.
  await expect(side.locator("[data-editor-open-page]")).toHaveCount(0);
  // The in-page step list is gone; the steps are one ordered list in the sidebar.
  await expect(page.locator("main").getByRole("navigation", { name: "Steps" })).toHaveCount(0);
  await expect(steps(page).getByRole("listitem")).toHaveCount(2);
  await expect(steps(page).getByRole("button", { name: /Write/ })).toHaveAttribute("aria-current", "step");
  await expect(steps(page).getByRole("button", { name: /Write/ })).toContainText("Current step");
  // Publishing is a button that opens a drawer, not a step.
  await expect(steps(page).getByRole("button", { name: /^Publish/ })).toHaveCount(0);
  await expect(page.locator("[data-shell-header-trail]").getByRole("button", { name: "Publish", exact: true })).toBeVisible();
  await page.screenshot({ path: `${evidence}/desktop-1280-editing-light.png` });

  // Selecting a step shows it; no navigation, no guard, and the address follows. The preview column comes with the settings (from 1280px), and the form keeps room.
  await steps(page).getByRole("button", { name: /Settings/ }).click();
  await expect(steps(page).getByRole("button", { name: /Settings/ })).toHaveAttribute("aria-current", "step");
  await expect(page).toHaveURL(new RegExp(`${url}\\?step=settings$`));
  await expect(side.locator("[data-contextual-back] a")).toBeVisible();
  const preview = page.getByRole("complementary", { name: "Preview" });
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((node) => Math.round(node.getBoundingClientRect().width))).toBe(352);
  expect(await page.locator("#blog-excerpt").evaluate((node) => node.getBoundingClientRect().width)).toBeGreaterThan(400);

  // The back link returns to the list; the editor context is cleared and the navigation sidebar returns.
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/blog$`));
  await expect(page.locator("[data-shell-editing]")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: /^Ministry navigation/ })).toBeVisible();
  // Going back in history shows the editor again with its sidebar.
  await page.goBack();
  await expect(sidebar(page)).toBeVisible();
});

test("leave guard: the exit paths ask while dirty; steps never do", async ({ page }) => {
  test.skip(off, "flag off");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { url } = await setup(page);
  await page.goto(`${url}?step=settings`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const dialog = page.getByRole("alertdialog", { name: "Leave without saving?" });
  const summary = page.locator("#blog-excerpt");
  await expect(sidebar(page).getByText("Unsaved changes")).toHaveCount(0);
  await summary.fill("Weekly study");
  await expect(sidebar(page).getByText("Unsaved changes")).toBeVisible();
  // Step links do not leave, so they do not ask.
  await steps(page).getByRole("button", { name: /Write/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(sidebar(page).getByText("Unsaved changes")).toBeVisible();
  // The back arrow asks; Stay keeps the draft.
  await sidebar(page).getByRole("link", { name: "Back to Articles", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Stay", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // The breadcrumb's ministry link too.
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Grace Church", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp("/blog/"));
  // After leaving, nothing was saved.
  await page.goto(`${url}?step=settings`);
  await expect(summary).toHaveValue("");
  // Closing the tab or reloading is guarded by the browser prompt while dirty.
  await summary.fill("Again");
  const prompted = new Promise<string>((resolve) => page.once("dialog", async (d) => { resolve(d.type()); await d.dismiss(); }));
  await page.evaluate(() => { location.reload(); });
  expect(await prompted).toBe("beforeunload");
});

test("keyboard path through the sidebar's steps", async ({ page }) => {
  test.skip(off, "flag off");
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { url } = await setup(page);
  await page.goto(url);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const write = steps(page).getByRole("button", { name: /Write/ }), settings = steps(page).getByRole("button", { name: /Settings/ });
  await write.focus();
  await page.keyboard.press("Tab");
  await expect(settings).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(settings).toHaveAttribute("aria-current", "step");
  await page.keyboard.press("Shift+Tab");
  await expect(write).not.toHaveAttribute("aria-current", "step");
});

test("phone: no sidebar column and no 1-checkmark step rail on the article editor", async ({ page }) => {
  test.skip(off, "flag off");
  test.setTimeout(300_000);
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 360, height: 780 });
  const { url } = await setup(page);
  for (const scheme of ["light", "dark"] as const) {
    await setColorMode(page, scheme, `${url}?step=settings`);
    await expect(page.locator("[data-editor-phone-steps]")).toHaveCount(0);
    await expect(page.locator("[data-sidebar='sidebar']")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await axe(page);
    await page.screenshot({ path: `${evidence}/phone-360-${scheme}.png` });
  }
});

test("five widths in light and dark: axe, no overflow, sidebar from 1024px, preview column from 1280px", async ({ page }) => {
  test.skip(off, "flag off");
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const { url } = await setup(page);
  for (const scheme of ["light", "dark"] as const) {
    await setColorMode(page, scheme, `${url}?step=settings`);
    for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1280, 900], [1440, 1000]] as const) {
      await page.setViewportSize({ width, height });
      // Below 1024px the article editor omits the 1-checkmark rail; from there the editing sidebar holds its steps.
      const desktop = width >= 1024;
      await expect(page.locator("[data-editor-hosted]")).toBeVisible();
      await expect(page.locator("[data-editor-phone-steps]")).toHaveCount(0);
      if (desktop) await expect(sidebar(page)).toBeVisible();
      await expect(page.getByRole("complementary", { name: "Preview" })).toBeVisible({ visible: width >= 1280 });
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await axe(page);
      if (width === 768) await page.screenshot({ path: `${evidence}/tablet-768-${scheme}.png` });
      if (width === 1280) await page.screenshot({ path: `${evidence}/desktop-1280-editing-${scheme}.png` });
    }
    // Collapsed icon rail: back arrow and numbered step markers with tooltips.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.keyboard.press("Control+b");
    await expect(page.locator("[data-state='collapsed']").first()).toBeVisible();
    await steps(page).getByRole("button", { name: /Write/ }).hover();
    await expect(page.getByRole("tooltip").filter({ hasText: "Write" })).toBeVisible();
    await page.keyboard.press("Control+b");
  }
});

test("role matrix: owner and admin edit with the sidebar; a viewer cannot open a draft", async ({ page, browser }) => {
  test.skip(off, "flag off");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const { tenant, url } = await setup(page);
  for (const role of ["admin", "viewer"]) {
    const { context, page: other } = await member(browser, page, tenant, role);
    try {
      await other.goto(url);
      await expect(other.locator("[data-hydrated=true]")).toBeVisible();
      if (role === "admin") {
        await expect(sidebar(other)).toBeVisible();
        await expect(steps(other).getByRole("listitem")).toHaveCount(2);
        await expect(other.locator("#blog-title")).toBeEnabled();
      } else {
        // A draft is for those who manage the blog.
        await expect(other.getByRole("heading", { name: "Ministry access denied" })).toBeVisible();
        await expect(sidebar(other)).toHaveCount(0);
        await expect(other.getByText("Grace Bible Study")).toHaveCount(0);
      }
    } finally { await context.close(); }
  }
});
