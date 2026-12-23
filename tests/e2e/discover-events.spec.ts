import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { discoverAdmin } from "./helpers/discover";
import { fakeEventInsert, fakeSearchDrop, fakeSearchSql } from "../helpers/fake-public-event-search";

// Discover > Events: a shelf on All, the Events chip with date chips and search, cards that open the public event page. Made-up events through a stand-in
// for the database search. Pictures (390 light and dark, 1440) are written only with HARVEST_E2E_SHOTS: =1 for test-results, or a folder; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_E2E_SHOTS, dir = shots === "1" ? "test-results/discover-events" : shots;

async function audit(page: Page, name: string) {
  for (const [width, mode] of [[390, "light"], [390, "dark"], [1440, "light"]] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    if (dir) await page.screenshot({ path: `${dir}/events-${name}-${width}-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("Discover shows upcoming public events: shelf on All, the Events view, date chips and search", async ({ page }) => {
  test.setTimeout(400_000);
  if (dir) await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const admin = await discoverAdmin();
  try {
    await admin.q(fakeSearchSql);
    const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const events: [string, number, boolean][] = [["Church picnic", 1, false], ["Online prayer night", 2, true], ["Young adults supper", 3, false], ["Marriage evening", 4, false],
      ["Food bank morning", 5, false], ["Baptism service", 6, false], ["Youth weekend", 20, false], ["Choir concert", 60, false]];
    for (const [title, days, online] of events) await admin.q(fakeEventInsert, [randomUUID(), title, at(days), at(days + 0.05), online, online ? null : "Town hall", "Grace Community Church", "grace-demo", title.toLowerCase().replaceAll(" ", "-")]);

    await page.goto("/discover");
    const shelf = page.locator("[data-discover-event-shelf]");
    await expect(shelf.locator("li")).toHaveCount(6);
    await audit(page, "all");
    await shelf.getByRole("link", { name: "See all" }).click();
    await expect(page).toHaveURL(/type=event/);
    const view = page.locator("[data-discover-events-view]"), cards = view.locator("[data-discover-events] li");
    await expect(cards).toHaveCount(8);
    await expect(cards.filter({ hasText: "Online prayer night" })).toContainText("Grace Community Church · Online");
    await expect(cards.filter({ hasText: "Church picnic" }).getByRole("link")).toHaveAttribute("href", "/l/grace-demo/events/church-picnic");
    await audit(page, "events");
    await view.getByRole("link", { name: "This week" }).click();
    await expect(cards).toHaveCount(6);
    await view.getByRole("link", { name: "Upcoming" }).click();
    await expect(cards).toHaveCount(8);
    await view.getByRole("searchbox", { name: "Search events" }).fill("choir");
    await view.getByRole("searchbox", { name: "Search events" }).press("Enter");
    await expect(cards).toHaveCount(1);
    await view.getByRole("searchbox", { name: "Search events" }).fill("nothing like this");
    await view.getByRole("searchbox", { name: "Search events" }).press("Enter");
    await expect(view.getByText("No events match")).toBeVisible();
  } finally {
    await admin.q(fakeSearchDrop).catch(() => undefined);
    await admin.end();
  }
});
