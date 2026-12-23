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
  // The star takes its own keys: Enter sets it and stays on the list (it does not open the record). Each press is proved by what a person
  // sees after a reload, not by the page's background refresh (a production build also prefetches this list, so that request cannot be told apart).
  const star = table.getByRole("button", { name: "Remove star from Ana Dumitru" }), unstarred = table.getByRole("button", { name: "Star Ana Dumitru" });
  async function press(button: ReturnType<typeof table.getByRole>, key: "Enter" | "Space") {
    const saved = page.waitForResponse((response) => response.url().endsWith("/star") && response.request().method() === "PUT");
    await button.press(key);
    expect((await saved).ok()).toBe(true);
    await expect(page).toHaveURL(/\/crm\/people$/);
    await page.reload();
    await page.waitForLoadState("networkidle");
  }
  await press(unstarred, "Enter");
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await press(star, "Space");
  await expect(unstarred).toHaveAttribute("aria-pressed", "false");
  await press(unstarred, "Enter");
  await expect(star).toHaveAttribute("aria-pressed", "true");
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
