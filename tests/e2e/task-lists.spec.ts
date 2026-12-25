import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Task lists (drawings: docs/design/reference/missing-screens, "lists" and "list"): create, rename, color and archive.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.LIST_SHOTS ?? "audit-shots/task-lists";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

async function shot(page: Page, name: string, open: () => Promise<void> = async () => {}) {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    for (const mode of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.reload();
      await open();
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`).toBe(true);
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
}

test("a ministry makes task lists, renames and recolors one, and archives it", async ({ page }) => {
  test.setTimeout(480_000);
  await mkdir(shots, { recursive: true });
  await signIn(page, `lists-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}/crm/tasks`;
  for (const [name, color, tasks] of [["Building", "accent-support-2", ["Order the chairs", "Call the painter"]], ["Kids", "accent-support-1", ["Print name tags"]], ["Music", "accent-support-3", []]] as const) {
    const made = await page.request.post(`/api/workspaces/${tenant}/crm/task-projects`, { headers, data: { name, color } });
    expect(made.ok()).toBe(true);
    const projectId = (await made.json()).id as string;
    for (const title of tasks) expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers, data: { title, projectId } })).ok()).toBe(true);
  }
  await page.goto(`${base}/lists`);
  // A tap before the screen is live does nothing, so it is tried until the sheet is there.
  const openNew = async () => {
    await expect(async () => {
      await page.getByRole("button", { name: "New list" }).filter({ visible: true }).first().click({ timeout: 2_000 });
      await expect(page.locator('[data-quick-create="task-list"]')).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
  };
  await openNew();
  const sheet = page.locator('[data-quick-create="task-list"]');
  await sheet.getByLabel("Name").fill("Youth");
  await sheet.getByRole("radio", { name: "Violet" }).click();
  await expect(sheet.locator("[data-list-color-check]")).toHaveCount(1);
  await sheet.getByRole("button", { name: "Create" }).click();
  const rows = page.locator("[data-task-lists]");
  await expect(rows.getByRole("link", { name: /Youth/ })).toContainText("0 open");
  // The bar's title and add button arrive once the screen is live.
  const live = async () => {
    if ((page.viewportSize()?.width ?? 0) >= 1024) return;
    await expect(page.locator("[data-phone-title]")).toContainText("Task lists");
    await expect(page.locator("[data-list-add]")).toBeVisible();
  };
  await shot(page, "lists", live);
  await shot(page, "new-list", openNew);

  // An opened list: its name and Back in the phone's header, and a task added here starts in it.
  await rows.getByRole("link", { name: /Youth/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Youth");
  const opened = async () => {
    if ((page.viewportSize()?.width ?? 0) >= 1024) return;
    await expect(page.locator("[data-phone-title]")).toContainText("Youth");
    await expect(page.locator("[data-phone-back]")).toBeVisible();
    // The menu is the same round button as Back, and the search is as wide as what stands under it.
    await expect(page.locator("[data-shell-header] [data-phone-more][data-round]")).toBeVisible();
    const edge = (selector: string) => page.locator(selector).first().evaluate((element) => Math.round(element.getBoundingClientRect().right));
    expect(await edge('[data-phone-list-head] [data-phone-slot="lead"]')).toBe(await edge("[data-phone-list-head] [data-phone-body]"));
  };
  await opened();
  const addSheet = page.locator('[data-quick-create="task"]');
  const openMore = async () => {
    await expect(async () => {
      await page.getByRole("button", { name: "More actions" }).filter({ visible: true }).first().click({ timeout: 2_000 });
      await expect(page.getByRole("button", { name: "Edit list" }).filter({ visible: true })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
  };
  await openMore();
  await page.getByRole("button", { name: "Add task" }).filter({ visible: true }).first().click();
  await addSheet.getByLabel("Title").fill("Book the hall");
  await addSheet.getByRole("button", { name: "More details" }).click();
  await expect(addSheet.getByLabel("List").locator("option:checked")).toHaveText("Youth");
  await addSheet.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Book the hall").first()).toBeVisible();
  await shot(page, "opened-list", opened);
  await openMore();
  await page.screenshot({ path: `${shots}/list-menu-390-light.png` });
  await page.reload();
  const openEdit = async () => {
    await expect(async () => {
      if ((page.viewportSize()?.width ?? 0) < 1024) {
        await page.getByRole("button", { name: "More actions" }).filter({ visible: true }).first().click({ timeout: 2_000 });
        await page.getByRole("button", { name: "Edit list" }).filter({ visible: true }).first().click({ timeout: 3_000 });
      } else await page.getByRole("button", { name: "Edit list" }).click({ timeout: 2_000 });
      await expect(sheet).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
  };
  await shot(page, "edit-list", openEdit);
  await openEdit();
  await sheet.getByLabel("Name").fill("Youth team");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Youth team");

  // Archive: back on the lists, under Archived, and brought back from there.
  // What was typed is kept when the list is archived.
  await openEdit();
  await sheet.getByLabel("Name").fill("Youth crew");
  await sheet.getByRole("button", { name: "Archive list" }).click();
  await expect(page).toHaveURL(new RegExp("/crm/tasks/lists$"));
  const archived = rows.getByRole("region", { name: "Archived" });
  await expect(archived).toContainText("Youth crew");
  await shot(page, "lists-archived", live);
  await expect(async () => {
    await archived.getByRole("button", { name: /Youth crew/ }).click({ timeout: 2_000 });
    await expect(sheet).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  await sheet.getByRole("button", { name: "Bring back" }).click();
  await expect(rows.getByRole("link", { name: /Youth crew/ })).toBeVisible();
  await expect(rows.getByRole("region", { name: "Archived" })).toHaveCount(0);
});
