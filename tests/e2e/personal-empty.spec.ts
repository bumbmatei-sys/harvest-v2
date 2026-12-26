import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// A person with nothing yet: every empty screen of the personal app offers its one next step, and each screen has one name.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/personal-empty";
const screens: readonly [path: string, step: string | null][] = [
  ["/account/connect", "Discover communities"],
  ["/account/events", "Discover events"],
  ["/account/activity", "Discover"],
  ["/account/communities", "Discover communities"],
  ["/account/prayer", "Add a prayer"],
  ["/account/serving", null],
  ["/account/churches", null],
  ["/account/notes", null],
  ["/account/saved", null],
  ["/account/learning", null],
  ["/account/resources", null],
  ["/account/profile", null],
  ["/account/welcome", null],
  ["/account/delete", null],
];

test("each empty screen offers its next step, on a phone and a computer", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  await page.goto("/account/welcome");
  const skip = page.getByRole("button", { name: "Skip" }).or(page.getByRole("link", { name: "Skip" }));
  // Skip saves first and then leaves; a page opened before it has left is cut off by that move.
  if (await skip.first().isVisible()) { await skip.first().click(); await page.waitForURL((url) => url.pathname !== "/account/onboarding"); }
  for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    for (const [path, step] of screens) {
      await page.goto(path);
      await settleForAxe(page);
      const name = `${path.split("/").pop()}-${width}-${scheme}`;
      await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
      if (step) await expect.soft(page.getByRole("main").getByRole("link", { name: step, exact: true }).or(page.getByRole("main").getByRole("button", { name: step, exact: true })).filter({ visible: true }), name).toHaveCount(1);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name).toBe(0);
      expect.soft((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((violation) => `${violation.id} ${violation.nodes[0]?.target}`), name).toEqual([]);
    }
    // A chip that leaves the list empty: the way back to every church.
    await page.goto("/account/churches?show=following");
    const all = page.getByRole("button", { name: "Show all churches", exact: true }).filter({ visible: true });
    if (await all.count()) { await all.first().click(); await expect(page).not.toHaveURL(/show=following/); }
    // A search with no result: the way back is one tap.
    await page.goto("/discover?q=zzqxnothing");
    const clear = page.getByRole("button", { name: "Clear search", exact: true }).or(page.getByRole("link", { name: "Clear search", exact: true })).filter({ visible: true });
    await expect(clear.last()).toBeVisible();
    await page.screenshot({ path: `${shots}/discover-none-${width}-${scheme}.png` });
    await clear.last().click();
    await expect(page).not.toHaveURL(/q=zzqxnothing/);
  }
});
