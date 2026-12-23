import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Bottom drawers (founder, 23 Dec 2026): as tall as their content, up to 80%, so a short form ends right under its button; what is filtered, searched
// or picked from can grow and stays at 80%. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, actionTimeout: 30_000, navigationTimeout: 120_000 });
test.skip(!unifiedNavOn, "the phone drawers ship with the unified menu");
const dir = process.env.R5_SHOTS ?? "audit-shots", full = Math.round(844 * 0.8);
const sheet = (page: Page) => page.locator('[data-slot="phone-sheet"], [data-slot="sheet-content"]').filter({ visible: true }).last();

/** Where the drawer and its lowest control end, once it has stopped moving. */
const measure = (page: Page) => sheet(page).evaluate(async (node) => {
  await Promise.all(node.getAnimations().map((animation) => animation.finished));
  const box = node.getBoundingClientRect();
  const lowest = Math.max(...[...node.querySelectorAll("button, input, textarea, select, a[href]")].filter((item) => (item as HTMLElement).offsetHeight > 1).map((item) => item.getBoundingClientRect().bottom));
  return { height: Math.round(box.height), bottom: Math.round(box.bottom), under: Math.round(box.bottom - lowest) };
});

async function picture(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/drawer-${name}-390-${mode}.png` });
  }
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

async function short(page: Page, name: string) {
  await expect(sheet(page)).toBeVisible();
  await expect.poll(async () => (await measure(page)).under, { message: `${name}: ends under its last control` }).toBeLessThanOrEqual(48);
  const at = await measure(page);
  expect(at.bottom, `${name}: at the bottom of the screen`).toBe(844);
  expect(at.height, `${name}: shorter than 80%`).toBeLessThan(full);
  await picture(page, name);
}

test("short drawers end under their button; a filter drawer stays at 80%", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await signIn(page, `drawers-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);

  // A new note folder.
  await page.goto("/account/notes");
  await expect(async () => {
    await page.locator("[data-phone-more]").click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "New folder" })).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await page.getByRole("dialog").getByRole("button", { name: "New folder" }).click();
  await expect(sheet(page).getByRole("textbox")).toBeVisible();
  await short(page, "note-folder");

  // A reminder, from the + on Calendar.
  await page.goto("/account/calendar");
  await expect(async () => {
    await page.locator("[data-phone-create]").click();
    await expect(page.locator('[data-create-kind="personalReminder"]')).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await page.locator('[data-create-kind="personalReminder"]').click();
  await expect(sheet(page).getByRole("textbox").first()).toBeVisible();
  await short(page, "reminder");

  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;

  // A new task.
  await page.goto(`/workspaces/${tenant}/crm/tasks?create=task`);
  await expect(page.locator("#task-title")).toBeVisible();
  const task = await measure(page);
  expect(task.bottom).toBe(844);
  expect(task.height).toBeLessThanOrEqual(full);
  await picture(page, "task");

  // A gift and a person, from the + as a phone opens them: both are longer than the drawer (the gift scrolls at 80%, a person is a full-screen form).
  for (const kind of ["gift", "person"]) {
    await page.goto(`/workspaces/${tenant}/home`);
    await expect(async () => {
      await page.locator("[data-phone-create]").click();
      await expect(page.locator(`[data-create-kind="${kind}"]`)).toBeVisible({ timeout: 3_000 });
    }).toPass();
    await page.locator(`[data-create-kind="${kind}"]`).click();
    await expect(page.getByRole("dialog").filter({ visible: true }).last().getByRole("textbox").first()).toBeVisible();
    if (kind === "gift") expect((await measure(page)).height).toBe(full);
    await picture(page, kind);
  }

  // Filters can grow while they are built, so their drawer is the full 80%.
  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  await expect(async () => {
    await page.locator("[data-phone-more]").click();
    await expect(sheet(page)).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await sheet(page).getByRole("button", { name: /filter/i }).first().click();
  await expect(page.locator("[data-ledger-filter-sheet]")).toBeVisible();
  await expect.poll(async () => (await measure(page)).height, { message: "filters" }).toBe(full);
  await picture(page, "ledger-filters-long");
});

// The keyboard ring on a phone: chips, ••• and the People star are drawn smaller than their tap area, and each must still show it.
test("phone chips, ••• and the People star show a focus ring", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Maria Ionescu" } })).status()).toBe(201);
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const main = page.locator("main");
  await expect(main.locator("[data-phone-rows] li").first()).toBeVisible();
  const ring = () => page.evaluate(() => {
    const node = document.activeElement!, drawn = (pseudo?: string) => { const style = getComputedStyle(node, pseudo); return style.outlineStyle === "solid" && parseFloat(style.outlineWidth) >= 2 && (!pseudo || style.content !== "none" && style.display !== "none"); };
    return drawn() || drawn("::before") || /0px 0px 0px 3px/.test(getComputedStyle(node).boxShadow);
  });
  const targets = [main.locator("[data-phone-list-head] [data-chip]").first(), main.locator("[data-phone-more]"), main.getByRole("button", { name: /^(Star|Remove star from) / }).first()];
  for (const [index, target] of targets.entries()) {
    let reached = false;
    for (let n = 0; n < 80 && !reached; n++) { await page.keyboard.press("Tab"); reached = await target.evaluate((node) => node === document.activeElement); }
    expect(reached, `target ${index} reached by Tab`).toBe(true);
    expect(await ring(), `target ${index} shows its ring`).toBe(true);
  }
});
