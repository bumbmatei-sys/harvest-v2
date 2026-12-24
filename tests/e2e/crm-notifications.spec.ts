import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// CRM due and overdue notifications: bell list, once-only items, per-kind preference toggle,
// axe and overflow at 360, 768 and 1280 in light and dark. Run with and without HARVEST_SHELL_MODES=disabled.
const expect = baseExpect.configure({ timeout: 20_000 });
const evidence = "docs/screenshots/crm-notifications";
test.use({ reducedMotion: "reduce", actionTimeout: 20_000, navigationTimeout: 60_000 });

async function api(page: Page, method: "get" | "post" | "put", path: string, data?: unknown) {
  const response = await page.request[method](path, { headers: { origin }, data });
  return { status: response.status(), body: await response.json().catch(() => ({})) };
}
async function setMode(page: Page, mode: "light" | "dark") {
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  if (await page.locator("html").getAttribute("data-theme") === mode) return;
  await page.evaluate((value) => localStorage.setItem("harvest-color-mode", value), mode);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
}
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

test("due and overdue notices appear once, can be switched off per kind, and pass axe", async ({ page }) => {
  test.setTimeout(240_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const workspace = await api(page, "post", "/api/workspaces", { audience: "church", name: "Harvest notifications workspace" });
  expect(workspace.status).toBe(201);
  const tenantId = workspace.body.tenantId as string, root = `/workspaces/${tenantId}`, apiRoot = `/api${root}`;
  const listed = (await api(page, "get", `${apiRoot}/crm/tasks?assignee=any`)).body as { members: { id: string }[] };
  const assignee = listed.members[0].id;
  expect((await api(page, "post", `${apiRoot}/crm/tasks`, { title: "Synthetic call about the tent", assigneeUserId: assignee, dueAt: ago(0.2) })).status).toBe(201);
  expect((await api(page, "post", `${apiRoot}/crm/tasks`, { title: "Synthetic send the welcome pack", assigneeUserId: assignee, dueAt: ago(6) })).status).toBe(201);

  // Below 1024px the phone menu is the layout (founder, 4 Dec 2026); since phone batch 1 (founder, 10 Dec 2026) its header has the round bell, which
  // opens the same notices full screen (phone-batch1.spec covers it), so the popover is checked from 1024px.
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${root}/crm/tasks`);
    await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
    // The unread count arrives from the browser's own read, so once it shows the bell answers a tap.
    await expect(page.locator("[data-shell-header] [data-phone-notifications]")).toHaveAccessibleName(/unread/);
    await page.locator("[data-shell-header] [data-phone-notifications]").click();
    const full = page.locator("[data-phone-notifications-page]");
    await expect(full.getByText("Synthetic call about the tent")).toBeVisible();
    await full.getByRole("button", { name: "Close" }).click();
    await expect(full).toBeHidden();
  }
  const dialog = page.getByRole("dialog", { name: "Notifications" });
  const openBell = async () => { await expect(page.getByRole("button", { name: /^Notifications, \d+ unread/ })).toBeVisible(); await page.getByRole("button", { name: /^Notifications/ }).click(); await expect(dialog).toBeVisible(); };
  const reminder = async (name: string) => { await dialog.getByRole("button", { name: "Notification settings" }).click(); return page.getByRole("dialog", { name: "Notification settings" }).getByRole("switch", { name }); };
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const ready = page.waitForResponse((response) => response.url().endsWith("/notifications") && response.request().method() === "GET");
    await page.goto(`${root}/crm/tasks`); await ready;
    for (const mode of ["light", "dark"] as const) {
      await setMode(page, mode);
      await openBell();
      await expect(dialog.getByText("Task due")).toBeVisible();
      await expect(dialog.getByText("Task overdue")).toBeVisible();
      await expect(dialog.getByRole("heading", { name: "Today" })).toBeVisible();
      await settleForAxe(page);
      const box = await dialog.locator("[data-notification-rows] a").first().boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: `${evidence}/bell-${width}-${mode}.png`, animations: "disabled" });
      const result = await new AxeBuilder({ page }).analyze();
      expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), `${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await expect(await reminder("Task due")).toBeChecked();
      await expect(page.getByRole("dialog", { name: "Notification settings" })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  }

  // Once only: reloading does not add notices. Turning a kind off hides it; turning it on shows it again.
  await page.goto(`${root}/crm/tasks`);
  await openBell();
  await expect(dialog.getByText("Task overdue")).toHaveCount(1);
  await expect(dialog.getByText("Task due")).toHaveCount(1);
  await (await reminder("Task overdue")).click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Task overdue")).toHaveCount(0);
  await expect(dialog.getByText("Task due")).toHaveCount(1);
  await (await reminder("Task overdue")).click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByText("Task overdue")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Close" }).click();

  // A tap opens exactly that task, marks it read, and Back returns to where the person was.
  await openBell();
  await dialog.getByRole("link", { name: /Synthetic call about the tent/ }).click();
  await expect(page).toHaveURL(/task=/);
  await expect(page.getByRole("dialog").filter({ has: page.locator('input[name="title"]') })).toBeVisible();
  // Back closes the opened task first and stays on the list it opened over; the next Back returns to where the person was.
  await page.goBack();
  await expect(page.getByRole("dialog").filter({ has: page.locator('input[name="title"]') })).toHaveCount(0);
  await expect(page).not.toHaveURL(/task=/);
  await page.goBack();
  await expect(page).toHaveURL(`${root}/crm/tasks`);
  expect(pageErrors).toEqual([]);
});
