import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// One look for the phone tool screens (founder's mockups): search text is 16px (under that an iPhone zooms in) with one gap after its icon, the search
// sits as high as Home's, and a list starts the same distance under its chips on the calendar as elsewhere.
const expect = base.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the shared phone lists ship with the unified menu");

const search = (page: Page) => page.locator('[data-phone-list-head] input[type="search"]').filter({ visible: true }).first().evaluate((input) => {
  const icon = input.parentElement!.querySelector("svg") ?? input.closest('[data-slot="input-group"]')!.querySelector("svg")!, style = getComputedStyle(input);
  const field = input.closest('[data-slot="input-group"]') ?? input;
  return { font: style.fontSize, gap: Math.round(input.getBoundingClientRect().x + parseFloat(style.paddingLeft) - icon.getBoundingClientRect().right), top: Math.round(field.getBoundingClientRect().y) };
});
const belowChips = (page: Page) => page.evaluate(() => {
  const chips = [...document.querySelectorAll("main nav:has(> [data-chip])")].find((e) => (e as HTMLElement).offsetWidth > 0)!;
  const row = document.querySelector("main [data-phone-rows] li, main [data-calendar-list] li")!;
  return Math.round(row.getBoundingClientRect().y - chips.getBoundingClientRect().bottom);
});

test("search fields, header height and list spacing are the same on every tool screen", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const post = (path: string, data: object) => page.request.post(`/api/workspaces/${tenant}/${path}`, { headers: { origin }, data });
  const me = ((await (await page.request.get(`/api/workspaces/${tenant}/crm/tasks?assignee=any`)).json()).members as { id: string }[])[0].id;
  expect((await post("crm/tasks", { title: "Call the hall", assigneeUserId: me, dueAt: new Date(Date.now() + 3600_000).toISOString().slice(0, 16) })).status()).toBe(201);
  expect((await post("contacts", { name: "Maria Ionescu" })).status()).toBe(201);

  await page.goto(`/workspaces/${tenant}/home`);
  const home = page.locator("[data-phone-search-row] [data-phone-search]");
  await expect(home).toHaveCSS("font-size", "16px");
  const top = Math.round((await home.boundingBox())!.y);

  for (const path of ["crm/people", "crm/tasks", "events", "calendar", "files", "docs", "giving/ledger"]) {
    await page.goto(`/workspaces/${tenant}/${path}`);
    await expect(page.locator('[data-phone-list-head] input[type="search"]').filter({ visible: true }).first()).toBeVisible();
    await expect.poll(async () => await search(page), { message: path }).toEqual({ font: "16px", gap: 8, top });
  }

  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("main [data-phone-rows] li").first()).toBeVisible();
  const people = await belowChips(page);
  await page.goto(`/workspaces/${tenant}/calendar`);
  await expect(page.locator("main [data-calendar-list] li").first()).toBeVisible();
  expect(await belowChips(page)).toBe(people);
});
