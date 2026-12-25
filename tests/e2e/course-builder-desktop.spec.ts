import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The course builder on a computer, as drawn: a new course, the course, a lesson open. 1024 and 1440, light and dark. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/course-builder-desktop";

async function look(page: Page, name: string) {
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test("a course is built on a computer: new, lessons, preview, undo and publish", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" }, timeout: 120_000 });
  const tenant = (await response.json() as { tenantId: string }).tenantId;
  await page.goto(`/workspaces/${tenant}/products/new/course`, { timeout: 120_000 });
  const builder = page.locator("[data-course-builder]");
  await expect(builder).toBeVisible();
  await look(page, "new");
  await builder.locator("#builder-title").fill("Foundations of faith");
  await builder.locator("#builder-summary").fill("Three short lessons for anyone new to church.");
  await builder.getByRole("button", { name: /Add video lesson/i }).click();
  await expect(page).toHaveURL(/products\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const lesson = page.locator("[data-course-lesson]");
  await expect(lesson).toBeVisible({ timeout: 90_000 });
  await page.locator("[data-lesson-title]").fill("Why we gather");
  await page.getByRole("switch", { name: "Visible to learners" }).click();
  await look(page, "lesson");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await builder.locator("[data-builder-add]").click();
  await page.getByRole("menuitem", { name: /text lesson/i }).click();
  await page.locator("[data-lesson-title]").fill("Reading together");
  await page.getByRole("switch", { name: "Visible to learners" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  const rows = builder.getByRole("list", { name: "Lessons" }).first().getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(page.locator('[data-course-preview="course"]')).toContainText("Reading together", { timeout: 60_000 });
  await builder.locator("#builder-summary").fill("Three short lessons for anyone new to church. Come as you are.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(builder.locator("#builder-summary")).toHaveValue("Three short lessons for anyone new to church.");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(builder.locator("#builder-summary")).toHaveValue(/Come as you are/);
  await look(page, "course");
  // Publishing needs a lesson learners can see.
  await builder.locator("[data-builder-publish]").click();
  const sheet = page.locator("[data-builder-publish-drawer]");
  await sheet.locator("[data-builder-confirm]").click();
  await expect(builder.locator("[data-builder-publish]")).toHaveText("Published", { timeout: 90_000 });
});
