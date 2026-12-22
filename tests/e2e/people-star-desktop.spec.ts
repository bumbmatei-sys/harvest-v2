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
  await table.getByRole("button", { name: "Star Ana Dumitru" }).click();
  await expect(table.getByRole("button", { name: "Remove star from Ana Dumitru" })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${dir}/desktop-star-list.png` });
  await page.getByRole("radio", { name: "Starred" }).click();
  await expect(table).toContainText("Ana Dumitru");
  await expect(table).not.toContainText("Caleb Vasile");
  await table.getByRole("link", { name: /Ana Dumitru/ }).first().click();
  const record = page.locator("main [data-person-star]").filter({ visible: true });
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/);
  await expect(record).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${dir}/desktop-star-record.png` });
  await record.click();
  await expect(record).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(record).toHaveAttribute("aria-pressed", "false");
});
