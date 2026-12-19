import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M19 (founder approval 11 Dec 2026): the ministry phone Home with the person's own quick-action tiles and the full-screen Edit Home
// view (reorder and hide blocks, choose tiles, Reset to default), saved per person and ministry. Desktop unchanged. Synthetic data only.
// Screenshots go to M19_SHOTS (default audit-shots/m19); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const dir = process.env.M19_SHOTS ?? "audit-shots/m19";

const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} overflow`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
  }
  await scheme(page, "light");
}
/** Every visible link, button and switch inside `scope` is a 44px target, or reaches it through an extension. */
async function tapTargets(page: Page, scope: string) {
  for (const target of await page.locator(`${scope} :is(a, button, [role=switch])`).all()) {
    if (!(await target.isVisible())) continue;
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await target.boundingBox();
    if (!box) continue;
    const hit = await target.evaluate((el, y) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2;
      return [y - 21, y + 21].every((at) => { const found = document.elementFromPoint(x, at); return !!found && (found === el || el.contains(found) || found.contains(el)); }); }, box.y + box.height / 2);
    expect(hit || box.height >= 44, `${await target.getAttribute("aria-label") ?? await target.textContent()} tap target`).toBe(true);
  }
}
const headings = (page: Page) => page.locator("main").getByRole("heading", { level: 2 });
const tiles = (page: Page) => page.getByTestId("home-quick").locator("a");

// Edit Home belongs to the earlier phone Home; the unified menu replaces it with Customize Home (UI rework R2, r2-ministry-home.spec.ts).
test.skip(unifiedNavOn, "the unified phone Home has Customize Home instead of Edit Home");
test("phone Home: own quick-action tiles and Edit Home, saved per person; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  for (const [name, slug] of [["Harvest", "harvest"], ["Prayer Room", "prayer-room"]]) expect((await post(page, `${api}/communities`, { name, slug: `${slug}-${randomUUID().slice(0, 6)}` })).ok()).toBe(true);
  await post(page, `${api}/contacts`, { name: "Synthetic Supporter", email: `m19-${randomUUID().slice(0, 6)}@example.invalid` });

  await test.step("default Home: the tiles under the communities and Edit Home at the end", async () => {
    await page.goto(`${root}/home`);
    await expect(headings(page)).toHaveText(["Needs attention", "Today’s schedule", "My tasks", "Ministry analytics", "Your communities", "Quick actions"]);
    await expect(tiles(page).first()).toHaveText("Task");
    expect(await tiles(page).count()).toBe(4);
    await expect(tiles(page).first()).toHaveAttribute("href", `${root}/crm/tasks?create=task`);
    await expect(page.getByTestId("edit-home-open")).toBeVisible();
    await tapTargets(page, "main");
    await page.locator("main").evaluate((el) => el.scrollTo(0, 0));
    await audit(page, "home-default", 390);
  });

  const defaults = await tiles(page).allTextContents();
  await test.step("Edit Home is a full-screen view: reorder, hide and choose tiles, then Save", async () => {
    await page.getByTestId("edit-home-open").click();
    const editor = page.getByTestId("edit-home");
    await expect(editor).toBeVisible();
    const box = (await editor.boundingBox())!;
    expect(Math.round(box.width)).toBe(390);
    await expect(editor.getByRole("heading", { name: "Blocks" })).toBeVisible();
    const blocks = editor.getByTestId("edit-home-blocks").getByRole("listitem");
    await expect(blocks).toHaveText(["Needs attention", "My tasks", "Ministry analytics", "Your communities", "Quick actions"].map((name) => new RegExp(name)));
    await expect(editor.getByRole("button", { name: "Move Needs attention up" })).toBeDisabled();
    await expect(editor.getByTestId("edit-home-quick")).toContainText(`${defaults.length} of 8`);
    await tapTargets(page, "[data-testid=edit-home]");
    await editor.evaluate((el) => el.scrollTo(0, 0));
    await audit(page, "edit-home", 390);
    // My tasks to the top, Ministry analytics and Your communities hidden.
    await editor.getByRole("button", { name: "Move My tasks up" }).click();
    await editor.getByRole("switch", { name: "Ministry analytics" }).click();
    await editor.getByRole("switch", { name: "Your communities" }).click();
    // Tiles: drop Task, add Document, and move it first.
    await editor.getByTestId("edit-home-quick").getByRole("switch", { name: "Task" }).click();
    await editor.getByTestId("edit-home-quick").getByRole("switch", { name: "Document" }).click();
    for (let i = 0; i < 3; i++) await editor.getByRole("button", { name: "Move Document up" }).click();
    await editor.getByTestId("edit-home-save").click();
    await expect(editor).toBeHidden();
  });

  const expected = ["Document", ...defaults.filter((name) => name !== "Task")];
  await test.step("the Home follows the saved layout, also after a reload", async () => {
    for (let i = 0; i < 2; i++) {
      await expect(headings(page)).toHaveText(["Today’s schedule", "My tasks", "Needs attention", "Quick actions"]);
      await expect(tiles(page)).toHaveText(expected);
      await page.reload();
    }
    await audit(page, "home-edited", 390);
  });

  await test.step("360 wide: no sideways scroll on the Home or in Edit Home", async () => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`${root}/home`);
    await audit(page, "home-edited", 360);
    await page.getByTestId("edit-home-open").click();
    await tapTargets(page, "[data-testid=edit-home]");
    await page.getByTestId("edit-home").evaluate((el) => el.scrollTo(0, 0));
    await audit(page, "edit-home", 360);
    await page.getByTestId("edit-home-header").getByRole("button", { name: "Back" }).click();
    await expect(page.getByTestId("edit-home")).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await test.step("desktop 1440 is unchanged: no tiles or Edit Home, and blocks hidden on the phone still show", async () => {
    const desk = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const wide = await desk.newPage();
    await wide.goto(`${root}/home`);
    await expect(wide.locator('[data-home-block="communities"]')).toBeVisible();
    await expect(wide.getByTestId("home-quick")).toBeHidden();
    await expect(wide.getByTestId("edit-home-open")).toBeHidden();
    await expect(wide.locator('[data-home-block="kpis"]')).toBeVisible();
    await wide.screenshot({ path: `${dir}/home-desktop-1440-light.png` });
    await desk.close();
  });

  await test.step("the route refuses a write from another origin", async () => {
    expect((await page.request.get(`${api}/home-layout`)).ok()).toBe(true);
    expect((await page.request.put(`${api}/home-layout`, { headers: { origin: "https://foreign.example.test" }, data: {} })).status()).toBe(403);
  });

  await test.step("Reset to default brings the prototype order and the default tiles back", async () => {
    await page.getByTestId("edit-home-open").click();
    await page.getByTestId("edit-home-reset").click();
    await expect(page.getByTestId("edit-home")).toBeHidden();
    await expect(headings(page)).toHaveText(["Needs attention", "Today’s schedule", "My tasks", "Ministry analytics", "Your communities", "Quick actions"]);
    await expect(tiles(page)).toHaveText(defaults);
    await page.reload();
    await expect(tiles(page)).toHaveText(defaults);
  });
  expect(errors).toEqual([]);
});
