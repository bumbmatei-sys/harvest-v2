import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { smallTouchTargets } from "./helpers/touch-targets";

// A page that fails or does not exist never leaves a blank screen: it says so and offers a next step.
const expect = baseExpect.configure({ timeout: 30_000 });

async function check(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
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
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await check(page, "not-found");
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
    await page.goto("/account/notes");
    await expect(page.getByRole("heading", { level: 1, name: "Couldn’t load this page" })).toBeVisible();
    await check(page, "load-error");
    await back(); moved = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Couldn’t load this page" })).toHaveCount(0);
    await expect(page.locator("main")).toContainText("Notes");
  } finally {
    if (moved) await back();
    await admin.end();
  }
});
