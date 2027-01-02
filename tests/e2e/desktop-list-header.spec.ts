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
]  as const;
// The second group (same header): a list with nothing to filter or sort has no Filters button, and one with no rows yet may have no search.
const more: readonly { name: string; path: string; title: string; add: string; named?: string; inFilters: readonly RegExp[] }[] = [
  { name: "projects", path: "campaigns", title: "Projects", add: "New project", named: "Search projects", inFilters: [/Drafts/] },
  { name: "communities", path: "communities", title: "Communities", add: "New community", named: "Search communities", inFilters: [] },
  { name: "newsletters", path: "newsletter/campaigns", title: "Newsletter", add: "New newsletter", inFilters: [/Name/, /Status/] },
  { name: "signup-forms", path: "newsletter/forms", title: "Sign-up forms", add: "New sign-up form", inFilters: [] },
  { name: "automations", path: "newsletter/automations", title: "Automations", add: "New automation", named: "Search automations", inFilters: [] },
];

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
  for (const list of [...lists, ...more] as typeof more) {
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/workspaces/${tenant}/${list.path}`);
      await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true", { timeout: 180_000 });
      const main = page.locator("main"), label = `${list.name} ${width}`;
      const title = main.getByRole("heading", { level: 1, name: new RegExp(`^${list.title}`) }).filter({ visible: true });
      const search = main.getByRole("searchbox").filter({ visible: true });
      const filters = main.getByRole("button", { name: "Filters", exact: true }).filter({ visible: true });
      const add = main.getByRole("button", { name: list.add, exact: true }).or(main.getByRole("link", { name: list.add, exact: true })).filter({ visible: true }).first();
      for (const part of [title, add]) await expect(part, label).toHaveCount(1);
      await expect(search, `${label}: search`).toHaveCount(list.named ? 1 : 0);
      await expect(filters, `${label}: Filters`).toHaveCount(list.inFilters.length ? 1 : 0);
      const shown = [...(list.named ? [search] : []), ...(list.inFilters.length ? [filters] : []), add];
      const row = await middle(page, title);
      for (const part of shown) expect(Math.abs(await middle(page, part) - row), `${label}: one row`).toBeLessThanOrEqual(3);
      let left = (await title.boundingBox())!;
      for (const part of shown) { const box = (await part.boundingBox())!; expect(left.x + left.width <= box.x, `${label}: title, Search, Filters, add`).toBe(true); left = box; }
      await expect(add).toHaveText(list.add);
      for (const part of [...(list.inFilters.length ? [filters] : []), add]) {
        expect(Math.round((await part.boundingBox())!.height), `${label}: 36px`).toBe(36);
        expect(await part.evaluate((element) => getComputedStyle(element).borderRadius), `${label}: radius`).toBe("10px");
      }
      // One Filters icon, the phone header's; the short word in the box, the long words as its name.
      if (list.inFilters.length) await expect(filters.locator("svg.lucide-sliders-horizontal"), `${label}: filters icon`).toHaveCount(1);
      if (list.named) {
        await expect(search).toHaveAttribute("placeholder", "Search");
        await expect(search).toHaveAccessibleName(list.named);
        looks.add(await search.evaluate((input) => { const style = getComputedStyle(input.closest('[data-slot="input-group"]')!); return `${style.backgroundColor} | ${style.borderTopColor} | ${style.boxShadow}`; }));
        expect(await search.evaluate((input) => { const field = input.closest('[data-slot="input-group"]')!; return [Math.round(field.getBoundingClientRect().height), getComputedStyle(field).borderRadius]; }), `${label}: search`).toEqual([36, "10px"]);
        if (width === 1440) expect(await search.evaluate((input) => input.closest('[data-slot="input-group"]')!.getBoundingClientRect().width), `${label}: room to type`).toBeGreaterThanOrEqual(270);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${label}: no sideways scroll`).toBeLessThanOrEqual(0);
      await page.screenshot({ caret: "initial", path: `${folder}/desk-${list.name}-${width}-light.png` });

      if (!list.inFilters.length) continue;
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
