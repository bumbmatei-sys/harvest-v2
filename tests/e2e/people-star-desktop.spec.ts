import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The viewer's own star on wide screens: the People table, the person's record and the Starred list share one stored value. Synthetic people only.
const dir = process.env.R4_SHOTS ?? "audit-shots";
test("a person is starred from the desktop table and record", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const name of ["Ana Dumitru", "Caleb Vasile"]) expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const table = page.getByRole("grid");
  // The star takes its own keys: Enter sets it and stays on the list (it does not open the record).
  const reloaded = () => page.waitForResponse((response) => response.url().includes("/crm/people") && response.request().headers()["rsc"] === "1").then((response) => response.finished());
  let refreshed = reloaded();
  await table.getByRole("button", { name: "Star Ana Dumitru" }).press("Enter");
  const star = table.getByRole("button", { name: "Remove star from Ana Dumitru" });
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await refreshed;
  await expect(page).toHaveURL(/\/crm\/people$/);
  refreshed = reloaded();
  await star.press("Space");
  await expect(table.getByRole("button", { name: "Star Ana Dumitru" })).toBeEnabled();
  await refreshed;
  refreshed = reloaded();
  await table.getByRole("button", { name: "Star Ana Dumitru" }).press("Enter");
  await expect(star).toBeEnabled();
  // The page reloads its rows after a star; filtering before that would be undone by it.
  await refreshed;
  // The side pane button beside it keeps its keys too.
  await table.getByRole("row", { name: /Caleb Vasile/ }).locator("[data-side-pane-open]").press("Enter");
  await expect(page.locator("[data-side-pane]")).toContainText("Caleb Vasile");
  await expect(page).toHaveURL(/\/crm\/people\?/);
  await page.locator("[data-side-pane-close]").click();
  // The arrows still move the grid from the star: down goes to the next row and the page stays on the list.
  const next = table.getByRole("row").nth(2).getByRole("gridcell").first();
  await table.getByRole("row").nth(1).locator("[data-person-star]").focus();
  await page.keyboard.press("ArrowDown");
  await expect(next).toBeFocused();
  await expect(page).toHaveURL(/\/crm\/people(\?.*)?$/);
  await page.screenshot({ path: `${dir}/desktop-star-list.png` });
  await page.getByRole("radio", { name: "Starred" }).click();
  await expect(page).toHaveURL(/starred/);
  await expect(table).toContainText("Ana Dumitru");
  await expect(table).not.toContainText("Caleb Vasile");
  await table.getByRole("link", { name: /Ana Dumitru/ }).first().click();
  const record = page.locator("main [data-person-star]").filter({ visible: true });
  // The record page compiles on its first open on a dev server.
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/, { timeout: 60_000 });
  await expect(record).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${dir}/desktop-star-record.png` });
  await record.click();
  await expect(record).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(record).toHaveAttribute("aria-pressed", "false");
});
