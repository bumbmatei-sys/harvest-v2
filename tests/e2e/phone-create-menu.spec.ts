import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { addMember } from "./helpers/follow-up";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Phone create menu (founder's prototype, 3 Dec 2026): the + sheet lists everything the viewer can create, from any tab, grouped like the
// prototype with the current tab's group first. The default phone layout. Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function openSheet(page: Page) {
  await page.getByRole("button", { name: "Create" }).click();
  const sheet = page.getByRole("dialog", { name: "Create" });
  await expect(sheet).toBeVisible();
  return sheet;
}

test("phone create menu: every kind from any tab, search, create intent and role gating", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;

  // The round + floats above the bottom bar on the screens without an add of their own (founder, 18 Dec 2026); a list with its own add control keeps that one.
  await page.goto(`${root}/crm/people`);
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  // Unified menu: the list header's add is hidden (the ••• sheet and the blue button run it); the empty state carries its own Add. The earlier menu shows the header add.
  if (unifiedNavOn) await expect(page.locator("[data-list-add]").first()).toBeHidden(); else await expect(page.locator("[data-phone-create]")).toHaveCount(0);
  if (unifiedNavOn) await expect(page.locator("[data-list-add]").first()).toHaveAttribute("aria-label", "Add person"); else await expect(page.locator("[data-list-add]:visible").first()).toHaveAccessibleName("Add person");
  await page.goto(`${root}/crm/tasks`);
  if (unifiedNavOn) await expect(page.locator("[data-list-add]").first()).toBeHidden(); else await expect(page.locator("[data-phone-create]")).toHaveCount(0);
  if (unifiedNavOn) await expect(page.locator("[data-list-add]").first()).toHaveAttribute("aria-label", "Add task"); else await expect(page.locator("[data-list-add]:visible").first()).toHaveAccessibleName("Add task");
  // From the Home dashboard the sheet is one flat list in the reference's order: Person, Task, Gift, Expense, Note, Message, Follow-up, Project (the campaign), Event, Fundraiser, then the other real actions.
  await page.goto(`${root}/home`);
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  let sheet = await openSheet(page);
  const groups = sheet.locator("[data-create-group]");
  expect(await groups.count()).toBeGreaterThanOrEqual(4);
  const kinds = await sheet.locator("[data-create-kind]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-create-kind")!));
  const reference = ["person", "task", "gift", "expense", "note", "message", "followUp", "campaign", "event", "fundraiser", "document", "upload", "organization", "pipeline", "form"];
  expect(kinds.slice(0, 2)).toEqual(["person", "task"]);
  expect(kinds.filter((kind) => reference.includes(kind)), "the reference's order").toEqual(reference.filter((kind) => kinds.includes(kind)));
  await expect(sheet.getByRole("option", { name: "Social post" })).toHaveAttribute("href", `${root}/social/compose`);
  await expect(sheet.getByRole("option", { name: "Article" })).toHaveAttribute("href", `${root}/blog?create=article`);
  await expect(sheet.getByRole("option", { name: "Form", exact: true })).toHaveAttribute("href", `${root}/crm/forms/new`);
  // Every pill is a 44px target, two to a row.
  const pills = sheet.locator("[data-create-kind]");
  for (const pill of await pills.all()) expect((await pill.boundingBox())!.height, await pill.textContent() ?? "pill").toBeGreaterThanOrEqual(44);
  const [first, second] = [await pills.nth(0).boundingBox(), await pills.nth(1).boundingBox()];
  // The unified phone opens the shared bottom sheet: 49px rows, one to a line; the earlier phone keeps two pills to a row.
  if (unifiedNavOn) { expect(second!.y).toBeGreaterThan(first!.y + 40); expect(first!.height).toBeGreaterThanOrEqual(48); } else expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
  // The sheet is capped below the full height and its list scrolls.
  const box = await sheet.boundingBox();
  expect(box!.height).toBeLessThanOrEqual(844 * (unifiedNavOn ? 0.93 : 0.85) + 1);
  expect(await sheet.locator("[cmdk-list]").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await settleForAxe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `create ${mode} overflow`).toBe(true);
    await page.screenshot({ path: `${dir}/phone-create-menu-home-390-${mode}.png` });
  }

  // Search filters by group and label, with an empty state.
  const search = sheet.getByRole("combobox", { name: "Search what to create" });
  await search.fill("post");
  await expect(sheet.locator("[data-create-kind]")).toHaveCount(1);
  await expect(sheet.getByRole("option", { name: "Social post" })).toBeVisible();
  await search.fill("store");
  // The R1 C sheet is one flat list (each row names its group below the label): every row left belongs to the Store group.
  expect(await sheet.locator("[data-create-kind]").evaluateAll((rows) => rows.every((row) => row.closest("[data-create-group]")?.getAttribute("data-create-group") === "store"))).toBe(true);
  await expect(sheet.getByRole("option", { name: "Course" })).toBeVisible();
  await scheme(page, "dark");
  await page.screenshot({ path: `${dir}/phone-create-menu-search-390-dark.png` });
  await scheme(page, "light");
  await page.screenshot({ path: `${dir}/phone-create-menu-search-390-light.png` });
  await search.fill("zzz");
  await expect(sheet.getByRole("status")).toHaveText(/Nothing matches/);
  await search.fill("");

  // Picking a kind closes the sheet and opens its create page.
  await sheet.getByRole("option", { name: "Form", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/forms/new$`));
  await expect(page.getByRole("dialog", { name: "Create" })).toHaveCount(0);

  // A dialog-based kind (Person) opens that list page's own create dialog once; the address loses ?create= so a reload does not reopen it.
  // The + belongs to Home's Today with the unified menu (Campaigns was the Ministry section's home page before).
  await page.goto(`${root}${unifiedNavOn ? "/home" : "/campaigns"}`);
  sheet = await openSheet(page);
  await expect(sheet.locator("[data-create-kind]").first()).toHaveAttribute("data-create-kind", "person");
  await sheet.getByRole("option", { name: "Person" }).click();
  const addPerson = page.getByRole("dialog", { name: "Add a person" });
  await expect(addPerson).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people$`));
  await page.screenshot({ path: `${dir}/phone-create-menu-add-person-390-light.png` });
  await page.keyboard.press("Escape");
  await expect(addPerson).toBeHidden();
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The same kind again opens it again.
  // The + belongs to Home's Today with the unified menu (Campaigns was the Ministry section's home page before).
  await page.goto(`${root}${unifiedNavOn ? "/home" : "/campaigns"}`);
  sheet = await openSheet(page);
  await sheet.getByRole("option", { name: "Person" }).click();
  await expect(page.getByRole("dialog", { name: "Add a person" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Article has no dialog: the blog list brings its New article button into focus (no draft is made from an address).
  await page.goto(`${root}/blog?create=article`);
  await expect(page.getByRole("button", { name: "New article" })).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`${root}/blog$`));

  // A viewer creates nothing, so the + button is absent even on the Home dashboard and no Campaign or Product kind is offered.
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await viewer.page.goto(`${root}/home`);
  await expect(viewer.page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(viewer.page.getByRole("button", { name: "Create" })).toHaveCount(0);
  await expect(viewer.page.getByRole("link", { name: "Campaign" })).toHaveCount(0);
  await expect(viewer.page.getByRole("link", { name: "Digital product" })).toHaveCount(0);
  await viewer.context.close();
  expect(errors).toEqual([]);
});
