import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Ministry Communities: flat divided rows with app tile (or community picture), name, visibility, status badge and chevron;
// search input; Created and Joined chips; ••• sheet with New community (managers) and view links. Synthetic communities only.
// Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => {
    const root = document.documentElement;
    root.dataset.theme = value;
    root.classList.toggle("dark", value === "dark");
  }, mode);
  await settleForAxe(page);
}

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Communities on unified phones: flat rows, search, chips, ••• sheet", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;

  for (const [name, slug] of [["Young Adults Circle", "young-adults-circle"], ["Sunday Volunteers", "sunday-volunteers"]] as const) {
    const res = await page.request.post(`/api/workspaces/${tenant}/communities`, {
      headers: { origin },
      data: { name, slug },
    });
    expect(res.status()).toBe(201);
  }

  await page.goto(`/workspaces/${tenant}/communities`);
  const main = page.locator("main");
  const rows = main.locator("[data-community-row]");
  await expect(rows).toHaveCount(2);
  await expect(main.locator("[data-community-rows]")).toContainText("Young Adults Circle");
  await expect(main.locator("[data-community-rows]")).toContainText("Sunday Volunteers");

  const chips = main.getByRole("navigation", { name: "Show" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Recent"]);
  // A community of one member shows no count (1 to 4 are withheld).
  await expect(main.locator("[data-community-rows]")).not.toContainText("member");
  await expect(main.locator("[data-phone-count]")).toHaveText("2 communities");

  await audit(page, "communities-created");
  await expectToolScreen(page, "Communities");

  // Search filters rows and shows empty state when no community matches.
  const search = main.getByRole("searchbox", { name: "Search communities" });
  await search.fill("Sunday");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Sunday Volunteers");
  await search.fill("zzz-no-match");
  await expect(rows).toHaveCount(0);
  await expect(main).toContainText("No communities match");
  await search.fill("");
  await expect(rows).toHaveCount(2);

  // ••• sheet includes Create action and view links.
  await main.locator("[data-phone-more]").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "New community" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Created" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Joined" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Created and Joined sit behind •••; while Joined is open a chip says so and returns to Created.
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("link", { name: "Joined" }).click();
  await expect(page).toHaveURL(/view=joined/);
  await expect(chips.getByTestId("tool-filter")).toHaveText("Joined");
  await expect(main.locator("[data-phone-more]")).toBeVisible();
  await audit(page, "communities-joined");

  // Desktop has one row: Created and Joined, then (on Created) Recent after a thin line.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/communities`);
  const row = main.getByRole("navigation", { name: "Show" }).locator("visible=true");
  await expect(row.locator("[data-chip]")).toHaveText(["Created", "Joined", "Recent"]);
  await expect(row.locator("[data-chip-divider]")).toHaveCount(1);
});
