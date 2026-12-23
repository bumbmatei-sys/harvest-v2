import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { signIn, origin } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The Store's pages as chips on a desktop, the phone's list: Your access and Analytics have a desktop way in. Pictures go to audit-shots; never committed.
const expect = check.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const chips = (page: Page) => page.locator("[data-store-tabs]");

test("desktop Store pages offer the phone's Store list as chips", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, `store-tabs-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/products`);
  for (const name of ["Your access", "Analytics"]) await expect(chips(page).getByRole("link", { name, exact: true }), name).toBeVisible();
  mkdirSync(shots, { recursive: true });
  await chips(page).getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/store/analytics$`));
  await expect(chips(page).getByRole("link", { name: "Analytics", exact: true })).toHaveAttribute("aria-current", "page");
  await chips(page).getByRole("link", { name: "Your access", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/store/access$`));
  await expect(chips(page).getByRole("link", { name: "Your access", exact: true })).toHaveAttribute("aria-current", "page");
  // Manage stays the open destination in the sidebar, and an empty list has no "0 items" above it.
  await expect(page.locator("[data-unified-nav]").getByRole("link", { name: "Products", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-store-access] [data-phone-count]")).toHaveCount(0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await page.screenshot({ path: `${shots}/store-tabs-1440-light.png`, animations: "disabled" });
  // Phones keep their own menu.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(chips(page)).toBeHidden();
});
