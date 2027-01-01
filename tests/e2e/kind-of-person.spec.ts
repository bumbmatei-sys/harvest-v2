import { mkdir } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// 0315 "Kind of person": set on New person, the person page and in bulk (table and phone), shown as a chip filter. Synthetic people only.
const dir = process.env.R4_SHOTS ?? "audit-shots";
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await page.waitForTimeout(300);
}
const shots = async (page: Page, name: string) => {
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/${name}-${mode}.png` }); }
  await scheme(page, "light");
};
test("staff say what kind of person someone is, one at a time or many at once", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  // Enough people that the phone list scrolls.
  for (const name of ["Ana Dumitru", "Caleb Vasile", ...Array.from({ length: 16 }, (_, index) => `Synthetic Person ${String(index + 1).padStart(2, "0")}`)]) {
    expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name } })).ok()).toBe(true);
  }
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const table = page.getByRole("grid");
  // No chip for a kind nobody has.
  await expect(page.getByRole("radio", { name: "All", exact: true })).toBeVisible();
  for (const name of ["Members", "Visitors", "Donors"]) await expect(page.getByRole("radio", { name })).toHaveCount(0);

  // New person: the chips are part of the form.
  await page.getByRole("button", { name: "Add person" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Full name").fill("Mara Ionescu");
  await form.getByRole("button", { name: "Visitor" }).click();
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/, { timeout: 60_000 });

  // The person page saves each tap, the chosen chip carries a tick, and the history says what changed.
  const visitor = page.getByRole("button", { name: "Visitor" }), donor = page.getByRole("button", { name: "Donor" });
  await expect(visitor).toHaveAttribute("aria-pressed", "true");
  await expect(visitor.locator("svg")).toHaveCount(1);
  await expect(donor.locator("svg")).toHaveCount(0);
  await donor.click();
  await expect(donor).toHaveAttribute("aria-pressed", "true");
  await expect(donor).toBeEnabled();
  await page.reload();
  await expect(donor).toHaveAttribute("aria-pressed", "true");
  await expect(donor.locator("svg")).toHaveCount(1);
  await expect(page.getByText("marked as Donor")).toBeVisible();
  await shots(page, "kind-person-1440");

  // Bulk, from the table: one row per kind, ticked when everyone chosen has it.
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.getByRole("radio", { name: "Donors" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Members" })).toHaveCount(0);
  const choose = async () => { for (const name of ["Ana Dumitru", "Caleb Vasile"]) await table.getByRole("checkbox", { name: `Select ${name}` }).click(); };
  await choose();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Set kind" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Member" })).toHaveAttribute("aria-checked", "false");
  await page.getByRole("menuitemcheckbox", { name: "Member" }).click();
  await expect(page.getByText("2 selected")).toBeHidden();
  // Undo puts back exactly what the change added.
  const undone = page.waitForResponse((response) => response.url().endsWith("/contacts/kinds"));
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await undone).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Members" })).toHaveCount(0);
  await choose();
  await page.getByRole("button", { name: "Set kind" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Member" }).click();
  await expect(page.getByText("2 selected")).toBeHidden();
  await page.reload();
  // Mixed: one of the two chosen is a member.
  await table.getByRole("checkbox", { name: "Select Ana Dumitru" }).click();
  await table.getByRole("checkbox", { name: "Select Synthetic Person 01" }).click();
  await page.getByRole("button", { name: "Set kind" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Member" })).toHaveAttribute("aria-checked", "mixed");
  await page.screenshot({ path: `${dir}/kind-bulk-1440.png` });
  await page.keyboard.press("Escape");

  // The chip filters the list through the shared filter.
  await page.getByRole("radio", { name: "Members" }).click();
  await expect(page).toHaveURL(/kind/);
  await expect(table).toContainText("Ana Dumitru");
  await expect(table).toContainText("Caleb Vasile");
  await expect(table).not.toContainText("Mara Ionescu");
  await shots(page, "kind-filtered-1440");
  // At 1024 the chips stay on the one row under the header (Filters, with sort and columns, is in the header itself).
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const chip = await page.getByRole("radio", { name: "All", exact: true }).boundingBox();
  const lastChip = await page.getByRole("radio", { name: "Members" }).boundingBox();
  expect(Math.abs(chip!.y - lastChip!.y)).toBeLessThan(20);

  // Phone: ••• "Select", then "Set kind".
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.getByRole("button", { name: "Members" })).toBeVisible();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select Mara Ionescu" }).filter({ visible: true }).click();
  await expect(page.getByText("1 selected")).toBeVisible();
  // Scrolled: the selection bar stays under the header band, never over the search.
  const last = page.getByRole("checkbox", { name: "Select Synthetic Person 16" }).filter({ visible: true });
  await last.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 2_000);
  await expect.poll(async () => {
    const bar = await page.locator("[data-selection-bar]").boundingBox(), search = await page.locator("main").getByRole("searchbox").boundingBox();
    return Math.round(bar!.y - (search!.y + search!.height));
  }).toBeGreaterThanOrEqual(8);
  await shots(page, "kind-select-scrolled-390");
  await page.getByRole("button", { name: "Set kind" }).click();
  await expect(page.locator("[data-sheet-title]")).toHaveText("Set kind");
  await shots(page, "kind-sheet-390");
  await page.getByRole("menuitemcheckbox", { name: "Visitor" }).click();
  await expect(page.getByText("1 selected")).toBeHidden();
  // The only visitor is gone, so is the chip.
  await page.reload();
  await expect(page.getByRole("button", { name: "Donors" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Visitors" })).toHaveCount(0);
  await shots(page, "kind-list-390");
  await page.getByRole("link", { name: /Mara Ionescu/ }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/, { timeout: 60_000 });
  await expect(visitor).toHaveAttribute("aria-pressed", "false");
  await shots(page, "kind-person-390");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
