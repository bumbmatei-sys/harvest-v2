import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { smallTouchTargets } from "./helpers/touch-targets";

// A page that fails or does not exist never leaves a blank screen: it says so and offers a next step.
const expect = baseExpect.configure({ timeout: 30_000 });

/** Opens the page with the device already in each mode, so what is checked is what the person gets: nothing sets the theme by hand. */
async function check(page: Page, path: string, name: string, shown: () => Promise<void>) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await page.goto(path);
    await shown();
    await expect(page.locator("html"), `${name} ${mode} theme`).toHaveAttribute("data-theme", mode);
    await expect(page.locator("html"), `${name} ${mode} palette`).toHaveAttribute("data-brand-theme", /.+/);
    await expect(page).toHaveTitle(/\S/);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${mode}`).toEqual([]);
    expect(await smallTouchTargets(page, { scope: "main", heightOnly: true }), `${name} ${mode} small targets`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${mode} scrolls sideways`).toBe(true);
    await page.screenshot({ path: `audit-shots/${name}-390-${mode}.png` });
  }
}

test("an unknown address says so and leads Home", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.goto("/no-such-page"))!.status()).toBe(404);
  await check(page, "/no-such-page", "not-found", () => expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible());
  await expect(page.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
});

test("a page that fails to load offers Try again, which fetches it again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  // The disposable test database only: move one database function away so the page's server read fails, then put it back.
  const admin = new Pool({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8"), max: 1 });
  const away = () => admin.query("alter function public.catalog_my_notes() rename to catalog_my_notes_away");
  const back = () => admin.query("alter function public.catalog_my_notes_away() rename to catalog_my_notes");
  let moved = false;
  try {
    await away(); moved = true;
    await check(page, "/account/notes", "load-error", () => expect(page.getByRole("heading", { level: 1, name: "Couldn’t load this page" })).toBeVisible());
    await back(); moved = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Couldn’t load this page" })).toHaveCount(0);
    await expect(page.locator("main")).toContainText("Notes");
  } finally {
    if (moved) await back();
    await admin.end();
  }
});

test("a missing ministry page keeps the shell, and looks the same to someone without access", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const workspace = await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json();
  const missing = `/workspaces/${workspace.tenantId}/campaigns/00000000-0000-4000-8000-000000000000`;
  const heading = () => expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await check(page, missing, "ministry-not-found", async () => {
    await heading();
    // The phone shell hides page titles and their subtitles; this screen's must stay (a 1px clipped heading would still count as visible).
    await expect(page.getByText("It may have moved, or you may not have access.")).toBeVisible();
    expect((await page.getByRole("heading", { level: 1, name: "Page not found" }).boundingBox())!.width).toBeGreaterThan(100);
    // A detail address: the shell's phone header with Back (the dock is hidden on detail screens by design).
    await expect(page.getByRole("banner").getByRole("button", { name: "Back" })).toBeVisible();
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await heading();
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  // Someone else, not a member: the same status and the same message.
  const status = (await page.goto(missing))!.status();
  await signIn(page);
  expect((await page.goto(missing))!.status()).toBe(status);
  await heading();
});
