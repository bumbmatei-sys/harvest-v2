import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";

// People screen layout (founder, 17 Dec 2026): one card on desktop (header row, toolbar with saved lists as tabs, table or empty state inside the
// frame, footer with the page controls and privacy line) and the phone order with the count in the chip row. Synthetic @example.invalid data on the
// local test database only. Screenshots go to test-results/people-layout/ (git-ignored) and are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = "test-results/people-layout";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
const PRIVACY = /People are private to this ministry/;
const DESCRIPTION = "Everyone you know, with the organizations they belong to.";

/** A full document load shows the server HTML before React hydrates; wait for the shell before clicking client controls (as crm.spec.ts does). */
async function hydrated(page: Page) {
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
}

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}

/** Axe on the whole page, the list card's touch targets on the phone and the sideways-scroll guard, in one mode. */
async function audit(page: Page, name: string, mode: "light" | "dark", width: number) {
  // ListResults dims the table while a navigation is pending (opacity-60, aria-busy): audit only once the list has settled.
  await expect(page.locator("main [aria-busy=\"true\"]")).toHaveCount(0);
  await scheme(page, mode);
  await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png`, fullPage: width < 1024 });
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 220)}`).join(" | ")}`), `${name} ${mode} axe`).toEqual([]);
}

test("People list: the empty state sits inside the list card, desktop and phone, light and dark", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "People layout empty ministry", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const card = () => page.locator("main [data-list-card]");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/crm/people`);
  await hydrated(page);
  // Desktop: one card with the title and count, the add and import actions, and the empty state with both actions inside it.
  await expect(card().getByRole("heading", { name: /^People\b/ })).toBeVisible();
  await expect(card().getByRole("button", { name: "Add person" }).first()).toBeVisible();
  await expect(card().getByRole("link", { name: "Import a spreadsheet" })).toBeVisible();
  await expect(card().getByText(PRIVACY)).toBeVisible();
  await expect(page.getByText(DESCRIPTION)).toHaveCount(0);
  await expect(card().getByText("CRM", { exact: true })).toHaveCount(0);
  await expect(card().getByRole("radiogroup", { name: "Saved lists" }).getByRole("radio", { name: "All", exact: true })).toHaveAttribute("aria-checked", "true");
  for (const mode of ["light", "dark"] as const) await audit(page, "people-empty", mode, 1440);

  // Phone: the search row, the chip row carries the count, and the empty state follows.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/crm/people`);
  await hydrated(page);
  await expect(page.locator("main [data-phone-count]")).toHaveText("0 people");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  await expect(card().getByRole("radiogroup", { name: "Saved lists" })).toBeHidden();
  for (const mode of ["light", "dark"] as const) {
    await audit(page, "people-empty", mode, 390);
    expect.soft((await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true })), `people empty ${mode} targets under 44px`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("People list: a filled list with tags, saved lists, filters and the phone count row", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "People layout filled ministry", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  const tag = randomUUID().slice(0, 6);
  const partner = (await (await post(page, `${api}/crm/fields`, { objectType: "person", label: "Tags", type: "multi_select", options: [{ value: "partner", label: "Partner" }, { value: "volunteer", label: "Volunteer" }] })).json()).key as string;
  const people = ["Maria Ionescu", "Andrei Pop", "Daniel Stan", "Elena Radu", "Ruth Mureșan", "Samuel Oprea"];
  const ids: string[] = [];
  for (const [index, name] of people.entries()) {
    const created = await (await post(page, `${api}/contacts`, { name, email: `${name.split(" ")[0]!.toLowerCase()}-${tag}@example.invalid`, phone: `+40 700 000 00${index}` })).json();
    ids.push(created.id as string);
  }
  // Two people carry two tags, one carries one (the Tags column shows the first and +N).
  const tagged: [number, string[]][] = [[0, ["partner", "volunteer"]], [1, ["partner"]]];
  for (const [index, values] of tagged) {
    const current = await (await page.request.get(`${api}/contacts/${ids[index]}`, { headers: { origin } })).json();
    expect((await page.request.patch(`${api}/contacts/${ids[index]}/fields`, { headers: { origin }, data: { version: current.version, values: { [partner]: values } } })).ok()).toBe(true);
  }

  const card = () => page.locator("main [data-list-card]");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/crm/people`);
  await hydrated(page);
  await expect(card().getByRole("heading", { name: /^People\b/ })).toBeVisible();
  // The table has the columns of the People list, with the sticky header and the tags cell (first tag and +1).
  for (const column of ["Name", "Email", "Phone", "Tags"]) await expect(card().getByRole("columnheader", { name: column, exact: true })).toBeVisible();
  expect(await card().locator("thead").evaluate((head) => getComputedStyle(head).position)).toBe("sticky");
  await expect(card().locator("tbody").getByText("Partner", { exact: true }).first()).toBeVisible();
  await expect(card().locator("tbody").getByText("+1", { exact: true }).first()).toBeVisible();
  await expect(card().getByText(PRIVACY)).toBeVisible();
  await expect(page.getByText(DESCRIPTION)).toHaveCount(0);

  // Saved lists: a new list from the list menu appears as a tab and opens with its tab selected.
  await card().getByRole("button", { name: "All people", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save as new list" }).click();
  const dialog = page.getByRole("dialog", { name: "Save as new list" });
  await dialog.getByLabel("List name").fill("Partners");
  await dialog.getByRole("button", { name: "Save list", exact: true }).click();
  await expect(page).toHaveURL(/view=/);
  const tabs = card().getByRole("radiogroup", { name: "Saved lists" });
  await expect(tabs.getByRole("radio", { name: "Partners", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(tabs.getByRole("radio", { name: "Starred", exact: true })).toHaveAttribute("aria-checked", "false");

  // Starred is a filter tab: it opens the list with the chip for that filter; search narrows the table and the count.
  await tabs.getByRole("radio", { name: "Starred", exact: true }).click();
  await expect(page).toHaveURL(/f=/);
  await expect(tabs.getByRole("radio", { name: "Starred", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(card().getByRole("list", { name: "Active filters" })).toBeVisible();
  await card().getByRole("button", { name: "Clear filters" }).click();
  await expect(card().getByRole("list", { name: "Active filters" })).toBeHidden();
  await card().getByRole("searchbox", { name: "Search people" }).fill("Maria");
  await card().getByRole("searchbox", { name: "Search people" }).press("Enter");
  await expect(card().locator("tbody").getByText("Maria Ionescu", { exact: true })).toBeVisible();
  await expect(card().locator("tbody").getByText("Andrei Pop", { exact: true })).toHaveCount(0);
  await card().getByRole("button", { name: "Clear filters" }).click();
  for (const mode of ["light", "dark"] as const) await audit(page, "people-filled", mode, 1440);

  // Phone: the count sits on the chips' row at the right (founder's People reference, 18 Dec 2026). The order holds.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/crm/people`);
  await hydrated(page);
  await expect(page.locator("main [data-phone-count]")).toHaveText("6 people");
  expect(await phoneListOrderProblems(page)).toEqual([]);
  const rowTops = await page.evaluate(() => {
    const top = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().top ?? NaN;
    return { count: top("main [data-phone-count]"), chips: top('main [data-phone-slot="chips"]') };
  });
  expect(Math.abs(rowTops.count - rowTops.chips)).toBeLessThan(24); // the count shares the chips' row at the right
  await expect(page.locator("main [data-phone-rows] li")).toHaveCount(6);
  for (const mode of ["light", "dark"] as const) await audit(page, "people-filled", mode, 390);
  expect(errors).toEqual([]);
});
