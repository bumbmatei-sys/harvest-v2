import { randomUUID } from "node:crypto";
import { pressHidden, unifiedNavOn } from "./helpers/unified-nav";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";

// Phone batch 2 (founder approval of 10 Dec 2026, no new kit items): M4 Reports, Forms and Imports and M5 Docs and Storage details on phones, from the
// founder's prototype (people.js, office.js). Desktop stays as it was. Synthetic @example.invalid data and the local test database only.
// Screenshots go to B2_SHOTS (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.B2_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
// A 2 x 2 PNG, enough for the file detail's picture preview.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGOUizrxn4GBgYGJAQoAIX4CQ8Tc1B8AAAAASUVORK5CYII=", "base64");

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** Light and dark at the current width: a screenshot each, no sideways scroll, 44px targets, axe (WCAG 2.2 AA). */
async function checkScreen(page: Page, name: string, { scope = "[data-shell-content]", axe = true }: { scope?: string; axe?: boolean } = {}) {
  const width = page.viewportSize()!.width;
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/b2-${name}-${width}-${mode}.png` });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${width} ${mode} targets under 44px`).toEqual([]);
    if (axe && width === 390) {
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    }
  }
}

test("phone Reports, Forms, Imports, Docs and Storage details; desktop unchanged", async ({ page }) => {
  test.setTimeout(1_200_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  const tag = randomUUID().slice(0, 6);
  for (const name of ["Andrei Pop", "Daniel Stan", "Elena Radu", "Maria Ionescu", "Ana Lupu", "Ioan Marin"]) expect((await post(page, `${api}/contacts`, { name, email: `${name.split(" ")[0]!.toLowerCase()}-${tag}@example.invalid` })).ok()).toBe(true);
  const prayer = (await (await post(page, `${api}/crm/forms`, { template: "prayer", destination: { type: "people" } })).json()).id as string;
  const { definition } = await (await page.request.get(`${api}/crm/forms/${prayer}`)).json() as { definition: { revision: number } };
  expect((await post(page, `${api}/crm/forms/${prayer}/publication`, { action: "publish", slug: `prayer-${tag}`, revision: definition.revision })).ok()).toBe(true);
  expect((await post(page, `${api}/crm/forms`, { template: "event", destination: { type: "people" } })).ok()).toBe(true);
  const imported = (await (await post(page, `${api}/crm/imports`, { entity: "person", clientKey: randomUUID(), fileName: "people.csv", csv: "Name,Email\nSynthetic A,a@example.invalid\nSynthetic B,b@example.invalid" })).json()).id as string;
  const doc = (await (await post(page, `${api}/docs`, { title: "Sunday service" })).json()).id as string;
  expect((await post(page, `${api}/docs`, { title: "Good Friday" })).ok()).toBe(true);
  const main = page.locator("main");

  // Two ministry uploads (desktop upload dialog): a picture and a text file.
  await page.goto(`${root}/files`);
  for (const file of [{ name: "welcome.png", mimeType: "image/png", buffer: png }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic notes\n") }]) {
    await page.getByTestId("upload-open").click();
    await page.getByLabel("Choose file").setInputFiles(file);
    await page.getByRole("button", { name: "Upload file", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "File uploaded and ready." })).toBeVisible();
    await page.keyboard.press("Escape");
  }

  // Desktop unchanged: the period tabs and card exports, the forms table and templates, the imports table, the files table.
  await page.goto(`${root}/crm/reports`);
  await expect(main.getByRole("tablist", { name: "Reporting period" })).toBeVisible();
  await expect(main.locator("[data-report-phone-bar]")).toBeHidden();
  await expect(main.getByTestId("report-export-deals")).toBeVisible();
  for (const [name, path, ready] of [["reports", "/crm/reports", main.getByTestId("report-export-deals")], ["forms", "/crm/forms", main.getByRole("table")],
    ["imports", "/crm/imports", main.getByRole("table", { name: "Import history" })], ["files", "/files", main.getByTestId("recent-files")], ["docs", "/docs", main.getByRole("table")]] as const) {
    await page.goto(`${root}${path}`);
    await expect(ready).toBeVisible();
    for (const rows of await main.locator("[data-phone-rows]").all()) await expect(rows).toBeHidden();
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `${name} desktop sideways scroll`).toBe(false);
    for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/b2-${name}-1440-${mode}.png` }); }
  }
  await page.goto(`${root}/crm/forms/${prayer}`);
  await expect(main.locator("[data-publication-state]")).toHaveText("Published");
  await expect(page.locator("[data-form-phone-bar]")).toBeHidden();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/b2-form-1440-${mode}.png` }); }

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    const full = width === 390;

    // Reports: on unified phone, flat summary rows, period chip row, and CSV exports in ••• sheet; legacy phone keeps period button, scope badge, More menu, and paired stat cards.
    await page.goto(`${root}/crm/reports`);
    if (unifiedNavOn) {
      await main.locator('[data-report-row="overview"] button').click();
      const unified = page.locator("[data-reports-unified]");
      await expect(unified).toBeVisible();
      const chips = unified.getByRole("navigation", { name: "Reporting period" });
      await expect(chips.getByRole("button")).toHaveText(["7 days", "30 days", "90 days", "This month", "Last month"]);
      await expect(main.getByRole("tablist", { name: "Reporting period" })).toBeHidden();
      await expect(main.getByTestId("report-export-deals")).toBeHidden();
      const cards = unified.getByTestId("report-stat");
      const [first, second] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
      expect(second.y).toBeGreaterThan(first.y);
      await checkScreen(page, "reports");
      if (full) {
        await page.locator("[data-report-detail]").getByRole("button", { name: "More actions" }).click();
        const dialog = page.getByRole("menu");
        await expect(dialog.getByRole("menuitem")).toHaveText(["Journey cards by outcome", "Open tasks now", "People by first source", "Stage to stage"]);
        await checkScreen(page, "reports-more", { scope: "[role=menu]", axe: false });
        await page.keyboard.press("Escape");
        await chips.getByRole("button", { name: "7 days" }).click();
        await expect(unified).toHaveAttribute("data-period", "last7");
        await expect(chips.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
      }
    } else {
      const bar = main.locator("[data-report-phone-bar]");
      await expect(bar.getByRole("button", { name: "Reporting period: 30 days" })).toBeVisible();
      await expect(main.getByRole("tablist", { name: "Reporting period" })).toBeHidden();
      await expect(main.getByTestId("report-export-deals")).toBeHidden();
      const cards = main.getByTestId("report-stat");
      const [first, second] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
      expect(Math.abs(first.y - second.y)).toBeLessThan(1);
      await checkScreen(page, "reports");
      if (full) {
        await bar.getByRole("button", { name: "More actions" }).click();
        await expect(page.getByRole("menuitem")).toHaveText(["Journey cards by outcome", "Open tasks now", "People by first source", "Stage to stage"]);
        await checkScreen(page, "reports-more", { scope: "[role=menu]", axe: false });
        await page.keyboard.press("Escape");
        await bar.getByRole("button", { name: "Reporting period: 30 days" }).click();
        await page.getByRole("menuitemradio", { name: "7 days" }).click();
        await expect(main.getByTestId("reports-page")).toHaveAttribute("data-period", "last7");
        await expect(bar.getByRole("button", { name: "Reporting period: 7 days" })).toBeVisible();
      }
    }

    // Forms: the phone list header (search, More and +), All/Published/Draft pills, the count, then one card of rows with status and counts.
    await page.goto(`${root}/crm/forms`);
    await expect(main.locator("[data-phone-count]")).toHaveText("2 forms");
    expect(await phoneListOrderProblems(page)).toEqual([]);
    const rows = main.locator("[data-phone-rows] [data-form-row]");
    await expect(rows).toHaveCount(2);
    await expect(main.locator(`[data-form-row="${prayer}"]`)).toContainText("Published");
    await expect(main.locator(`[data-form-row="${prayer}"]`)).toContainText("0 responses");
    await checkScreen(page, "forms");
    if (unifiedNavOn) { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: "Filter: Draft" }).click(); }
    else await main.getByRole("navigation", { name: "Show" }).getByRole("button", { name: "Draft" }).click();
    await expect(main.locator("[data-phone-count]")).toHaveText("1 form");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Event registration");
    // The list comes back as it was left: switch the filter off again, so the next width starts from the whole list.
    await main.getByRole("navigation", { name: "Show" }).getByRole("button", { name: unifiedNavOn ? "Draft" : "All", exact: true }).click();
    await expect(rows).toHaveCount(2);

    // New form: templates as compact cards, the shell's back button instead of the close button.
    await page.goto(`${root}/crm/forms/new`);
    await expect(main.locator("[data-form-new] a[aria-label]").first()).toBeHidden();
    await checkScreen(page, "form-new");

    // The form builder: no breadcrumb; More and the Publish pill in the top bar; the add-question menu in the bottom drawer.
    await page.goto(`${root}/crm/forms/${prayer}`);
    await expect(main.getByRole("navigation", { name: "Breadcrumb" })).toBeHidden();
    await expect(page.locator("[data-phone-title]")).toHaveText("");
    const formBar = page.locator("[data-form-phone-bar]");
    await expect(formBar.getByRole("button", { name: "More actions" })).toBeVisible();
    await expect(main.locator("[data-publish]")).toBeHidden();
    // The founder's 1 Jan decisions: Saved, Publish/Published, then More on the far right with clear space; Undo and Redo move into More.
    await expect(formBar.locator("[data-phone-save-status]")).toHaveAttribute("data-phone-save-status", "saved");
    await expect(formBar.locator("[data-phone-save-status]")).toContainText("Saved");
    for (const name of ["Undo", "Redo"]) await expect(formBar.getByRole("button", { name, exact: true })).toHaveCount(0);
    const publishButton = formBar.locator("[data-published-phone]");
    const moreButton = formBar.getByRole("button", { name: "More actions" });
    await expect(publishButton).toHaveText("Published");
    const [publishBox, moreBox] = [(await publishButton.boundingBox())!, (await moreButton.boundingBox())!];
    expect(moreBox.x - (publishBox.x + publishBox.width), `clear gap between Publish and More at ${width}`).toBeGreaterThanOrEqual(8);
    const bar = (await formBar.boundingBox())!;
    expect(bar.x, `top bar fits at ${width}`).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width, `top bar fits at ${width}`).toBeLessThanOrEqual(width);
    await expect(main.locator("[data-responses]")).toBeHidden();
    await expect(main.locator("[data-publication-state]")).toBeHidden();
    await checkScreen(page, "form", { scope: "body" });
    // The narrowest phone, live and then with unpublished changes (the last width: the edit stays unpublished): the whole top bar stays on screen.
    if (!full) {
      const fits = async (state: string) => {
        const box = (await formBar.boundingBox())!;
        expect(box.x + box.width, `${state} fits at 320`).toBeLessThanOrEqual(320);
      };
      await page.setViewportSize({ width: 320, height: 844 });
      await fits("Published");
      const description = main.getByRole("textbox", { name: "Form description" });
      const before = await description.inputValue();
      await description.fill(`${before} Updated.`);
      await expect(formBar.locator("[data-publish-phone]")).toHaveText("Publish changes");
      await fits("Publish changes");
      await page.screenshot({ path: `${dir}/b2-form-320-changes.png` });
      await description.fill(before);
      await page.setViewportSize({ width, height: 844 });
    }
    const views = main.locator("[data-form-views]");
    const viewsRadius = await views.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
    // No card around the views (founder, 2 Jan, replacing the rounded bar): phone-form-bar.spec.ts checks that nothing shows around the strip.
    expect(viewsRadius, `sticky views bar without a card at ${width}`).toBe(0);
    await views.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(main.locator('[data-settings-section="end"] input')).toBeVisible();
    for (const name of ["Add", "Insert name"]) expect((await main.getByRole("button", { name, exact: true }).boundingBox())!.height, `${name} at ${width}`).toBeGreaterThanOrEqual(44);
    await checkScreen(page, "form-settings", { scope: "body" });
    await views.getByRole("button", { name: "Build", exact: true }).click();
    // One row per question: handle, type, •••; no separate "Edit" word, the question itself opens it.
    const card = main.locator("[data-question-list] > li").first();
    await expect(card.getByText("Edit", { exact: true })).toHaveCount(0);
    await card.getByRole("button", { name: /^Actions for/ }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Move up", "Move down", "Delete"]);
    await page.keyboard.press("Escape");
    // Check the Add question search icon sits inside its field box at both 390px and 360px.
    await main.locator("[data-add-question]").click();
    const drawer = page.getByRole("dialog", { name: "Add question" });
    await expect(drawer).toBeVisible();
    const searchGroup = drawer.locator('[data-slot="input-group"]').first();
    const searchIcon = searchGroup.locator("svg").first();
    const [groupBox, iconBox] = [(await searchGroup.boundingBox())!, (await searchIcon.boundingBox())!];
    expect(iconBox.x, `search icon inside field left at ${width}`).toBeGreaterThanOrEqual(groupBox.x);
    expect(iconBox.x + iconBox.width, `search icon inside field right at ${width}`).toBeLessThanOrEqual(groupBox.x + groupBox.width);
    expect(iconBox.y, `search icon inside field top at ${width}`).toBeGreaterThanOrEqual(groupBox.y);
    expect(iconBox.y + iconBox.height, `search icon inside field bottom at ${width}`).toBeLessThanOrEqual(groupBox.y + groupBox.height);
    if (full) {
      await checkScreen(page, "form-add-question", { scope: "[role=dialog]" });
      await drawer.locator("[data-group]").first().click();
      await expect(drawer.locator("[data-submenu]")).toBeVisible();
      await drawer.getByRole("button", { name: "Back" }).first().click();
      await expect(drawer.locator("[data-submenu]")).toHaveCount(0);
    }
    await page.keyboard.press("Escape");
    if (full) {
      await formBar.getByRole("button", { name: "More actions" }).click();
      await expect(page.getByRole("menuitem")).toHaveText(["0 responses", "Undo", "Redo", "Add Prayer request to favorites", "Duplicate", "Add a task", "Open form", "Copy link", "Unpublish", "Pin to Home"]);
      await expect(page.getByRole("menuitem", { name: "Undo", exact: true })).toHaveAttribute("data-disabled", "");
      await expect(page.getByRole("menuitem", { name: "Redo", exact: true })).toHaveAttribute("data-disabled", "");
      await page.keyboard.press("Escape");
    }

    // Imports: More (import status) and +, the count, one card of rows; New import fills the screen with the drop area.
    await page.goto(`${root}/crm/imports`);
    await expect(main.locator("[data-phone-count]")).toHaveText("1 import");
    expect(await phoneListOrderProblems(page, { lead: false, chips: false })).toEqual([]);
    await expect(main.locator("[data-phone-rows] li")).toHaveCount(1);
    await expect(main.getByRole("table", { name: "Import history" })).toBeHidden();
    await checkScreen(page, "imports");
    await pressHidden(main.locator("[data-list-add]"));
    const dialog = page.getByRole("dialog", { name: "Import a CSV file" });
    expect((await dialog.boundingBox())!.width).toBeGreaterThanOrEqual(width - 1);
    await expect(dialog.locator("[data-drop-zone]")).toBeVisible();
    await checkScreen(page, "import-new", { scope: "[role=dialog]" });
    await page.keyboard.press("Escape");

    // One import: its own header, the rows checked, one docked Import button.
    await page.goto(`${root}/crm/imports/${imported}`);
    await expect(main.getByRole("heading", { name: "Import people" })).toHaveCount(1);
    await expect(page.locator("[data-shell-header]")).toBeHidden();
    await expect(page.locator("[data-screen-dock] button").filter({ visible: true })).toHaveText("Import 2 people");
    await checkScreen(page, "import");

    // Docs: the row menu in the bottom drawer, rename and move full screen, the page tools in the drawer frame.
    await page.goto(`${root}/docs`);
    await expect(page.locator('[data-hydrated="true"]')).toHaveCount(1);
    const actions = main.getByRole("button", { name: "Actions for Good Friday" });
    if (unifiedNavOn) await actions.press("Enter");
    else await actions.click();
    const menu = page.locator(unifiedNavOn ? "[data-row-options-sheet]" : "[data-doc-row-menu]");
    await expect(menu.getByRole("button", { name: /^(Open|Rename|Duplicate|Move to…|Archive|Move to trash)$/ })).toContainText([...(unifiedNavOn ? [] : ["Open"]), "Rename", "Duplicate", "Move to…", "Archive", "Move to trash"]);
    await checkScreen(page, "docs-row-menu", { scope: "[role=dialog]" });
    await menu.getByRole("button", { name: "Rename" }).click();
    const rename = page.getByRole("dialog", { name: "Rename doc" });
    expect((await rename.boundingBox())!.width).toBeGreaterThanOrEqual(width - 1);
    await checkScreen(page, "docs-rename", { scope: "[role=dialog]" });
    await page.keyboard.press("Escape");
    await page.goto(`${root}/docs/${doc}`);
    await page.locator("[data-docs-menu-trigger]").click();
    await page.getByRole("tab", { name: "This page" }).click();
    await page.locator("[data-docs-menu]").getByRole("button", { name: "Show page history" }).click();
    await expect(page.locator('[data-docs-panel-sheet="drawer"]')).toBeVisible();
    const history = page.locator('[data-docs-panel-sheet="drawer"] [data-docs-panel="history"]');
    await expect(history.getByText("No earlier versions yet").or(history.locator("[data-history] li").first())).toBeVisible();
    await checkScreen(page, "doc-history", { scope: '[data-docs-panel-sheet="drawer"]' });
    await page.keyboard.press("Escape");

    // Files: with the unified menu one flat list (folders first, no cards) with the list or grid choice behind •••; before it the folder row scrolls
    // sideways and the list or grid switch sits above the rows. A file opens full screen either way.
    await page.goto(`${root}/files`);
    const recent = main.getByTestId("recent-files");
    if (unifiedNavOn) await expect(main.getByTestId("folder-cards")).toHaveCount(0);
    else expect(await main.getByTestId("folder-cards").evaluate((list) => getComputedStyle(list).overflowX)).toBe("auto");
    const fileRows = recent.locator(unifiedNavOn ? '[data-file-row="file"]' : "[data-phone-rows] li");
    await expect(fileRows).toHaveCount(2);
    await checkScreen(page, "files");
    await recent.getByRole("button", { name: "welcome.png" }).click();
    const detail = page.locator("[data-file-detail]");
    await expect(detail.locator('[data-file-preview="image"] img')).toBeVisible();
    await expect(detail.locator("[data-file-facts]")).toContainText("Private to ministry");
    await expect(detail.getByRole("button", { name: "Download welcome.png" })).toBeVisible();
    await checkScreen(page, "file-detail", { scope: "[data-file-detail]" });
    await detail.getByRole("button", { name: "Back" }).click();
    const chooseView = async (name: "Grid view" | "List view") => {
      if (!unifiedNavOn) return recent.getByRole("button", { name }).click();
      await main.locator("[data-phone-more]").click();
      await page.getByRole("dialog").getByRole("button", { name }).click();
    };
    await chooseView("Grid view");
    await expect(recent.locator("[data-phone-grid] li")).toHaveCount(unifiedNavOn ? 2 + await recent.locator('[data-file-tile="folder"]').count() : 2);
    await checkScreen(page, "files-grid");
    await chooseView("List view");
    await pressHidden(page.locator("[data-list-add], [data-testid=upload-open-phone], [data-testid=upload-open]").first());
    const upload = page.getByRole("dialog", { name: "Upload a file" });
    expect((await upload.boundingBox())!.width).toBeGreaterThanOrEqual(width - 1);
    await expect(upload.locator("[data-drop-zone]")).toBeVisible();
    await checkScreen(page, "upload", { scope: "[role=dialog]" });
    await page.keyboard.press("Escape");
  }
  expect(errors).toEqual([]);
});
