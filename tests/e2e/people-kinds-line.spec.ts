import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// With a chip for every kind of person, the People toolbar stays on one line at 1024px, and history names kinds as ordinary words.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("People at 1024 keeps search, filter, sort and columns on one line with all kind chips; history reads in lower case", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1024, height: 800 });
  await signIn(page, `kinds-line-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Kinds Church", audience: "church" } })).json()).tenantId as string;
  const person = (await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Synthetic regular" } })).json()).id as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts/kinds`, { headers: { origin }, data: { ids: [person], add: ["member", "visitor", "donor"], remove: [] } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const main = page.locator("main");
  await expect(main.getByRole("radiogroup", { name: "Saved lists" }).getByRole("radio")).toHaveCount(5);
  const middle = async (locator: import("@playwright/test").Locator) => { const box = (await locator.boundingBox())!; return box.y + box.height / 2; };
  const line = await middle(main.getByRole("searchbox").first());
  for (const control of [main.getByRole("button", { name: "Filters", exact: true }), main.getByRole("button", { name: /^Sort/ }), main.getByRole("button", { name: /^Columns/ })])
    expect(Math.abs(await middle(control.filter({ visible: true }).first()) - line)).toBeLessThan(4);
  // The chips share that line: what does not fit scrolls, none drops to a second row.
  for (const chip of await main.getByRole("radiogroup", { name: "Saved lists" }).getByRole("radio").all())
    expect(Math.abs(await chip.evaluate((element) => { const box = element.getBoundingClientRect(); return box.y + box.height / 2; }) - line)).toBeLessThan(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "audit-shots/people-1024-kinds.png" });

  await page.goto(`/workspaces/${tenant}/crm/people/${person}`);
  await expect(main.getByText("marked as member, visitor, and donor")).toBeVisible();
});
