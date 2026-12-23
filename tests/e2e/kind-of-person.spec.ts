import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// 0315 "Kind of person": set on New person, the person page and in bulk (table and phone), shown as a chip filter. Synthetic people only.
const dir = process.env.R4_SHOTS ?? "audit-shots";
test("staff say what kind of person someone is, one at a time or many at once", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const name of ["Ana Dumitru", "Caleb Vasile"]) expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/people`);

  // New person: the chips are part of the form.
  await page.getByRole("button", { name: "Add person" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Full name").fill("Mara Ionescu");
  await form.getByRole("button", { name: "Visitor" }).click();
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/, { timeout: 60_000 });

  // The person page saves each tap, and the history says what changed.
  const visitor = page.getByRole("button", { name: "Visitor" }), donor = page.getByRole("button", { name: "Donor" });
  await expect(visitor).toHaveAttribute("aria-pressed", "true");
  await donor.click();
  await expect(donor).toHaveAttribute("aria-pressed", "true");
  await expect(donor).toBeEnabled();
  await page.reload();
  await expect(donor).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Marked as Donor")).toBeVisible();
  await page.screenshot({ path: `${dir}/kind-person-1440.png` });

  // Bulk, from the table.
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const table = page.getByRole("grid");
  await table.getByRole("checkbox", { name: "Select Ana Dumitru" }).click();
  await table.getByRole("checkbox", { name: "Select Caleb Vasile" }).click();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Set kind" }).click();
  await page.screenshot({ path: `${dir}/kind-bulk-1440.png` });
  await page.getByRole("menuitem", { name: "Add Member" }).click();
  await expect(page.getByText("2 selected")).toBeHidden();
  // Undo puts back exactly what the change added.
  const undone = page.waitForResponse((response) => response.url().endsWith("/contacts/kinds"));
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await undone).ok()).toBe(true);
  await page.reload();
  await expect(table).not.toContainText("Member");
  await table.getByRole("checkbox", { name: "Select Ana Dumitru" }).click();
  await table.getByRole("checkbox", { name: "Select Caleb Vasile" }).click();
  await page.getByRole("button", { name: "Set kind" }).click();
  await page.getByRole("menuitem", { name: "Add Member" }).click();
  await expect(page.getByText("2 selected")).toBeHidden();
  await page.reload();

  // The chip filters the list through the shared filter.
  await page.getByRole("radio", { name: "Members" }).click();
  await expect(page).toHaveURL(/kind/);
  await expect(table).toContainText("Ana Dumitru");
  await expect(table).toContainText("Caleb Vasile");
  await expect(table).not.toContainText("Mara Ionescu");
  await page.screenshot({ path: `${dir}/kind-filtered-1440.png` });

  // Phone: ••• "Select", then "Set kind".
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await page.getByRole("button", { name: "More actions", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Mara Ionescu" }).filter({ visible: true }).click();
  await expect(page.getByText("1 selected")).toBeVisible();
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.screenshot({ path: `${dir}/kind-select-390-${theme}.png` });
  }
  await page.getByRole("button", { name: "Set kind" }).click();
  await page.getByRole("menuitem", { name: "Remove Visitor" }).click();
  await expect(page.getByText("1 selected")).toBeHidden();
  await page.getByRole("link", { name: /Mara Ionescu/ }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/, { timeout: 60_000 });
  await expect(visitor).toHaveAttribute("aria-pressed", "false");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.screenshot({ path: `${dir}/kind-person-390-${theme}.png` });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
