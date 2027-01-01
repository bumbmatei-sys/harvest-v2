import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The desktop list header (founder, point 56.2): one row of 52px with the title and its count on the left and Search, the Filters icon and the add
// button on the right, 36px high with a 10px radius. Sort, columns, Import, Privacy requests and Export live in Filters: none of them disappears.
// Synthetic data only.
const lists = [
  { name: "people", path: "crm/people", title: "People", add: "Add person", named: "Search by name, email, phone, handle or organization", inFilters: [/^Sort/, /^Columns/, /Import/, /Privacy requests/, /Export/] },
  { name: "organizations", path: "crm/companies", title: "Organizations", add: "Add organization", named: "Search by name or domain", inFilters: [/^Sort/, /^Columns/, /Import/, /Export/] },
  { name: "forms", path: "crm/forms", title: "Forms", add: "New form", named: "Search forms", inFilters: [/Recently edited/, /Name \(A to Z\)/] },
] as const;

const middle = async (page: Page, part: ReturnType<Page["locator"]>) => { const box = (await part.boundingBox())!; return box.y + box.height / 2; };

test.use({ actionTimeout: 30_000 });
test("desktop list header: one row, and every control still there", async ({ page }) => {
  test.setTimeout(600_000);
  const folder = process.env.B1_SHOTS ?? "audit-shots";
  await mkdir(folder, { recursive: true });
  const headers = { origin };
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const name of ["Anna Synthetic", "Ben Synthetic"]) expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name } })).ok()).toBe(true);

  // One look for the search box on every list (review of #1287).
  const looks = new Set<string>();
  for (const list of lists) {
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/workspaces/${tenant}/${list.path}`);
      await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true", { timeout: 180_000 });
      const main = page.locator("main"), label = `${list.name} ${width}`;
      const title = main.getByRole("heading", { level: 1, name: new RegExp(`^${list.title}`) }).filter({ visible: true });
      const search = main.getByRole("searchbox").filter({ visible: true });
      const filters = main.getByRole("button", { name: "Filters", exact: true }).filter({ visible: true });
      const add = main.getByRole("button", { name: list.add, exact: true }).or(main.getByRole("link", { name: list.add, exact: true })).filter({ visible: true }).first();
      for (const part of [title, search, filters, add]) await expect(part, label).toHaveCount(1);
      const row = await middle(page, title);
      for (const part of [search, filters, add]) expect(Math.abs(await middle(page, part) - row), `${label}: one row`).toBeLessThanOrEqual(3);
      const [a, b, c, d] = [(await title.boundingBox())!, (await search.boundingBox())!, (await filters.boundingBox())!, (await add.boundingBox())!];
      expect(a.x + a.width <= b.x && b.x + b.width <= c.x && c.x + c.width <= d.x, `${label}: title, Search, Filters, add`).toBe(true);
      await expect(add).toHaveText(list.add);
      // One Filters icon, the phone header's; the short word in the box, the long words as its name.
      await expect(filters.locator("svg.lucide-sliders-horizontal"), `${label}: filters icon`).toHaveCount(1);
      await expect(search).toHaveAttribute("placeholder", "Search");
      await expect(search).toHaveAccessibleName(list.named);
      looks.add(await search.evaluate((input) => { const style = getComputedStyle(input.closest('[data-slot="input-group"]')!); return `${style.backgroundColor} | ${style.borderTopColor} | ${style.boxShadow}`; }));
      for (const [what, part] of [["Filters", filters], ["add", add]] as const) {
        expect(Math.round((await part.boundingBox())!.height), `${label}: ${what} 36px`).toBe(36);
        expect(await part.evaluate((element) => getComputedStyle(element).borderRadius), `${label}: ${what} radius`).toBe("10px");
      }
      expect(await search.evaluate((input) => { const field = input.closest('[data-slot="input-group"]') ?? input.parentElement!; return [Math.round(field.getBoundingClientRect().height), getComputedStyle(field).borderRadius]; }), `${label}: search`).toEqual([36, "10px"]);
      if (width === 1440) expect(await search.evaluate((input) => (input.closest('[data-slot="input-group"]') ?? input).getBoundingClientRect().width), `${label}: room to type`).toBeGreaterThanOrEqual(270);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${label}: no sideways scroll`).toBeLessThanOrEqual(0);
      await page.screenshot({ caret: "initial", path: `${folder}/desk-${list.name}-${width}-light.png` });

      await filters.click();
      const panel = page.getByRole("dialog").filter({ visible: true }).first();
      for (const control of list.inFilters) {
        const found = panel.getByRole("button", { name: control }).or(panel.getByRole("link", { name: control })).or(panel.getByRole("radio", { name: control })).or(panel.getByRole("menuitemradio", { name: control }));
        await expect(found.first(), `${label}: ${control} is in Filters`).toBeVisible();
      }
      if (width === 1440) await page.screenshot({ caret: "initial", animations: "disabled", path: `${folder}/desk-${list.name}-filters.png` });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; document.documentElement.classList.add("dark"); });
    await page.waitForTimeout(400);
    await page.screenshot({ caret: "initial", path: `${folder}/desk-${list.name}-1440-dark.png` });
  }
  expect([...looks], "one search box look").toHaveLength(1);
});
