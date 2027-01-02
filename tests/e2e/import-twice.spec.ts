import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The same CSV again leaves its rows out, says why, and adds them only when asked.
const expect = baseExpect.configure({ timeout: 30_000 });

test("importing the same names again skips them, and Add them again is the person's choice", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/crm/imports`, csv = "Name\nSynthetic Ada\nSynthetic Ben";
  const upload = async () => {
    const made = await page.request.post(api, { headers: { origin }, data: { entity: "person", clientKey: crypto.randomUUID(), fileName: "people.csv", csv } });
    return (await made.json()) as { id: string };
  };
  const first = await upload();
  await page.goto(`/workspaces/${tenant}/crm/imports/${first.id}`);
  await page.getByRole("button", { name: "Import 2" }).filter({ visible: true }).click();
  await expect(page.locator('[data-import-screen="completed"]')).toBeVisible();

  const second = await upload();
  await page.goto(`/workspaces/${tenant}/crm/imports/${second.id}`);
  const rows = page.locator("[data-import-rows] li");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Imported earlier.");
  const choice = page.getByRole("button", { name: /2 rows added before/ });
  await expect(choice).toContainText("Skip them");
  await choice.click();
  await page.locator("[data-import-again]").getByText("Add them again").click();
  await expect(choice).toContainText("Add them again");
  await expect(page.getByRole("button", { name: "Import 2" }).filter({ visible: true })).toBeVisible();
});
