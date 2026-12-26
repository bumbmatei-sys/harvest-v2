import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Bottom drawers (founder, 23 Dec 2026): as tall as their content, up to 80%, so a short form ends right under its button; what is searched, picked from
// or grows while open stays at 80%. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, actionTimeout: 30_000, navigationTimeout: 120_000 });
test.skip(!unifiedNavOn, "the phone drawers ship with the unified menu");
const dir = process.env.R5_SHOTS ?? "audit-shots", full = Math.round(844 * 0.8);
const sheet = (page: Page) => page.locator('[data-slot="phone-sheet"], [data-slot="sheet-content"]').filter({ visible: true }).last();

/** The page has started and finished loading, so a tap does something: the ministry shell says so; a personal page is waited for by the network. */
const ready = async (page: Page) => {
  if (page.url().includes("/workspaces/")) await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  else await page.waitForLoadState("networkidle");
};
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

test("short drawers end under their button, a fixed filter drawer too; a long one stops at 80%", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await signIn(page, `drawers-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);

  // A new note folder.
  await page.goto("/account/notes");
  await ready(page);
  await page.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "New folder" }).click();
  await expect(sheet(page).getByRole("textbox")).toBeVisible();
  await short(page, "note-folder");

  // A reminder, from the + on Calendar.
  await page.goto("/account/calendar");
  await ready(page);
  await page.locator("[data-phone-create]").click();
  await page.locator('[data-create-kind="personalReminder"]').click();
  await expect(sheet(page).getByRole("textbox").first()).toBeVisible();
  await short(page, "reminder");

  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;

  // A new task.
  await page.goto(`/workspaces/${tenant}/crm/tasks?create=task`);
  // Opened from the address while the page starts: still the drawer, not the desktop dialog.
  await expect(sheet(page).locator("#qn-task-title")).toBeVisible();
  const task = await measure(page);
  expect(task.bottom).toBe(844);
  expect(task.height).toBeLessThanOrEqual(full);
  await picture(page, "task");

  // A gift and a person, from the + as a phone opens them: both are longer than the drawer (the gift scrolls at 80%, a person is a full-screen form).
  for (const kind of ["gift", "person"]) {
    await page.goto(`/workspaces/${tenant}/home`);
    await ready(page);
    await page.locator("[data-phone-create]").click();
    await page.locator(`[data-create-kind="${kind}"]`).click();
    await expect(page.getByRole("dialog").filter({ visible: true }).last().getByRole("textbox").first()).toBeVisible();
    if (kind === "gift") expect((await measure(page)).height).toBe(full);
    await picture(page, kind);
  }

  // Filters can grow while they are built, so their drawer is the full 80%.
  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  await ready(page);
  await page.locator("[data-phone-more]").click();
  await sheet(page).getByRole("button", { name: /filter/i }).first().click();
  await expect(page.locator("[data-ledger-filter-sheet]")).toBeVisible();
  // Its fields are fixed, so it follows them like a form; this one is tall (a calendar) but stays within 80%.
  await expect.poll(async () => (await measure(page)).under, { message: "filters end under their buttons" }).toBeLessThanOrEqual(48);
  expect((await measure(page)).height).toBeLessThanOrEqual(full);
  await picture(page, "ledger-filters");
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

/** A phone keyboard, faked as iOS reports it: the page keeps its size and only the visual viewport gets shorter (0 puts it away). */
const keyboard = (page: Page, visible: number) => page.evaluate((height) => {
  const viewport = window.visualViewport!;
  if (height) Object.defineProperty(viewport, "height", { configurable: true, get: () => height });
  else delete (viewport as unknown as { height?: number }).height;
  viewport.dispatchEvent(new Event("resize"));
}, visible);

test("with the keyboard open a short drawer stays on screen, its button stays reachable and it does not jump afterwards", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 320, height: 568 });
  await signIn(page, `keyboard-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const drawers: [string, () => Promise<void>][] = [
    ["note folder", async () => { await page.goto("/account/notes"); await ready(page); await page.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: "New folder" }).click(); }],
    ["reminder", async () => { await page.goto("/account/calendar"); await ready(page); await page.locator("[data-phone-create]").click(); await page.locator('[data-create-kind="personalReminder"]').click(); }],
    ["prayer", async () => { await page.goto("/account/prayer"); await ready(page); await page.locator("[data-phone-create]").click(); await page.locator('[data-create-kind="prayer"]').click(); }],
  ];
  const box = async () => sheet(page).evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished));
    const { top, bottom, height } = node.getBoundingClientRect();
    return { top: Math.round(top), bottom: Math.round(bottom), height: Math.round(height) };
  });
  for (const [name, open] of drawers) {
    await open();
    await expect(sheet(page).getByRole("textbox").first(), name).toBeVisible();
    const before = await box();
    await keyboard(page, 280);
    await expect.poll(async () => (await box()).bottom, { message: `${name}: sits on the keyboard` }).toBe(280);
    expect((await box()).top, `${name}: its top is on screen`).toBeGreaterThanOrEqual(0);
    await expect(sheet(page).locator('[data-slot="sheet-title"]').first(), name).toBeInViewport({ ratio: 1 });
    await expect(sheet(page).getByRole("button", { name: /^(Close|Back)$/ }).first(), name).toBeInViewport({ ratio: 1 });
    const submit = sheet(page).locator('button[type="submit"]').last();
    await submit.scrollIntoViewIfNeeded();
    const at = (await submit.boundingBox())!;
    expect(at.y + at.height, `${name}: the button is above the keyboard`).toBeLessThanOrEqual(280);
    await keyboard(page, 0);
    await expect.poll(async () => await box(), { message: `${name}: back as it was` }).toEqual(before);
  }
});
