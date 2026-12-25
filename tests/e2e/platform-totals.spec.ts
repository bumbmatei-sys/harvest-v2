import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U09-07 totals report: Harvest staff read counts; everyone else gets "not found". The test server opens the switch; it is off everywhere else.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/platform-totals";

test("staff read the totals on a phone and a computer; nobody else does", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(shots, { recursive: true });
  const email = await signIn(page, `totals-${randomUUID()}@example.invalid`);
  expect((await page.goto("/platform/totals"))?.status()).toBe(404);
  // Nor does the browser title say the page exists.
  await expect(page).not.toHaveTitle(/First week totals/);
  const admin = await discoverAdmin();
  try {
    await admin.grantStaff(email, "admin");
    await page.goto("/platform");
    await page.getByRole("link", { name: "First week totals" }).click();
    await expect(page.getByRole("heading", { name: "First week totals", level: 1 })).toBeVisible();
    for (const [width, height] of [[390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
        await settleForAxe(page);
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${width} ${scheme}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} sideways scroll`).toBe(true);
        await page.screenshot({ path: `${shots}/totals-${width}-${scheme}.png` });
      }
    }
    // Six counted months, the newest open, and no small number anywhere.
    await expect(page.locator("[data-totals-month]")).toHaveCount(6);
    await expect(page.locator('[data-total="unfinished-goal"]')).toContainText(/Fewer than 10|\d{2,}/);
    const values = await page.locator("[data-total] span").allInnerTexts();
    expect(values.filter((value) => /^\d$/.test(value.trim()))).toEqual([]);
  } finally { await admin.end(); }
});
