import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Ministry Docs on unified phones: title · search · chips · flat ItemGroup rows · •••.
// Synthetic docs only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the unified tool list pattern ships with the unified menu");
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

test("Docs on unified phones: flat ItemGroup rows, folders, chips, search, and More sheet", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;

  const folderRes = await page.request.post(`/api/workspaces/${tenant}/docs/folders`, {
    headers: { origin },
    data: { name: "Meeting Notes", parentId: null },
  });
  expect(folderRes.status()).toBe(200);

  for (const title of ["Sunday Order", "Volunteer Guide"]) {
    const docRes = await page.request.post(`/api/workspaces/${tenant}/docs`, {
      headers: { origin },
      data: { title, folderId: null },
    });
    expect(docRes.status()).toBe(200);
  }

  await page.goto(`/workspaces/${tenant}/docs`);
  const main = page.locator("main");
  await expect(main.locator("[data-docs-unified-folders]")).toBeVisible();
  await expect(main.locator("[data-docs-unified-folders] [data-testid='doc-folder-card']")).toHaveCount(1);
  await expect(main.locator("[data-docs-unified-rows]")).toBeVisible();
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(2);
  await expect(main.locator("[data-phone-count]")).toContainText("2");

  const chips = main.locator("[data-phone-slot='chips']");
  await expect(chips.getByRole("button")).toHaveText(["All", "Created by me", "Shared with me", "Private"]);

  await audit(page, "docs");
  await expectToolScreen(page, "Docs");

  // Rows end in a chevron; the star is in the row's actions (a long press, or this keyboard button). Archived and Trash are ••• filters.
  await main.getByRole("button", { name: "Actions for Sunday Order" }).press("Enter");
  await page.locator("[data-row-options-sheet]").getByRole("button", { name: "Star Sunday Order" }).click();
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Filter: Starred" }).click();
  await expect(page).toHaveURL(/favorites=1/);
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(1);
  await expect(main.locator("[data-docs-unified-rows]")).toContainText("Sunday Order");
  await chips.getByTestId("tool-filter").click();
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(2);
  // Whose docs: both are this person's, private until shared with the ministry, and none is someone else's.
  await chips.getByRole("button", { name: "Created by me" }).click();
  await expect(page).toHaveURL(/scope=mine/);
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(2);
  await chips.getByRole("button", { name: "Shared with me" }).click();
  await expect(page).toHaveURL(/scope=shared/);
  await expect(main.locator("[data-docs-unified-rows]")).toHaveCount(0);
  await chips.getByRole("button", { name: "All" }).click();
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(2);
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Filter: Trash" }).click();
  await expect(page).toHaveURL(/status=trash/);
  await chips.getByTestId("tool-filter").click();
  // A trashed doc opens nothing, so its row opens its actions on a tap (it ends in •••), and Restore brings it back.
  await main.getByRole("button", { name: "Actions for Sunday Order" }).press("Enter");
  await page.locator("[data-row-options-sheet]").getByRole("button", { name: "Move to trash" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Move to trash" }).click();
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(1);
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Filter: Trash" }).click();
  await expect(page).toHaveURL(/status=trash/);
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(1);
  await main.locator("[data-docs-unified-rows] [data-doc-row]").click();
  await page.locator("[data-row-options-sheet]").getByRole("button", { name: "Restore" }).click();
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(0);
  await chips.getByTestId("tool-filter").click();
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(2);

  // The ••• sheet still holds the sort options.
  await main.locator("[data-phone-more]").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // No bell in the header: notifications are a row in ••• (with a count only when something is unread).
  await expect(main.locator("[data-list-actions] svg.lucide-bell")).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Notifications" })).toContainText("No notifications");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Search narrows the list.
  const search = main.locator("[data-phone-slot='lead'] input[type='search']");
  await search.fill("Volunteer");
  await expect(page).toHaveURL(/q=Volunteer/);
  await expect(main.locator("[data-docs-unified-rows] [data-doc-row]")).toHaveCount(1);
  await expect(main.locator("[data-docs-unified-rows]")).toContainText("Volunteer Guide");
});
