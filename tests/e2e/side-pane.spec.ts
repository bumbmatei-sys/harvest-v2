import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Phase 0 S5 (shared side pane) and S6 (assistant view, kit ai-chat18, behind a server-side switch that is off by default). Two real consumers:
// CRM People (the person grid) and Campaigns (the campaign list). Synthetic @example.invalid data and the local test database only; the
// assistant makes no request of any kind. Screenshots go to SIDE_PANE_SHOTS (default audit-shots/); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.SIDE_PANE_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
const pane = (page: Page) => page.locator("[data-side-pane]");

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, tag = randomUUID().slice(0, 6);
  const maria = (await (await post(page, `${api}/contacts`, { name: "Maria Ionescu", email: `maria-${tag}@example.invalid`, phone: "+40 700 123 456" })).json()).id as string;
  expect((await post(page, `${api}/contacts`, { name: "Andrei Pop", email: `andrei-${tag}@example.invalid` })).ok()).toBe(true);
  const campaign = await post(page, `${api}/campaigns`, { name: "Autumn Welcome", type: "conference" }, { "Idempotency-Key": randomUUID() });
  expect(campaign.status()).toBe(201);
  return { tenant, root: `/workspaces/${tenant}`, maria, campaign: (await campaign.json()).id as string };
}
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function shots(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/side-pane-${name}-${width}-${mode}.png` });
    const result = await new AxeBuilder({ page }).include("[data-side-pane]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
  }
}

test("desktop: CRM people and campaigns open in the docked side pane; reload keeps it, Back and Close close it, access fails closed", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  const { root, maria, campaign } = await ministry(page);
  await page.context().addCookies([{ name: "harvest-phone-menu", value: "on", url: origin }]);

  // The assistant is hidden by default: no header button, and its address opens nothing.
  await page.goto(`${root}/crm/people`);
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.locator("[data-assistant-open]")).toHaveCount(0);
  await page.goto(`${root}/crm/people?pane=assistant`);
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(pane(page)).toHaveCount(0);

  // Consumer 1, CRM People: the row's button opens the person beside the list; the page narrows to make room.
  await page.goto(`${root}/crm/people`);
  const open = page.getByRole("button", { name: "Open Maria Ionescu in side pane" });
  await open.click();
  await expect(page).toHaveURL(new RegExp(`[?&]pane=person\\.${maria}$`));
  await expect(pane(page)).toHaveAttribute("data-side-pane-view", "person");
  await expect(pane(page).locator("[data-side-pane-record=person]")).toContainText("Maria Ionescu");
  await expect(pane(page)).toContainText(/maria-.*@example\.invalid/);
  await expect(pane(page).getByRole("heading", { name: "Person" })).toBeFocused();
  const [inset, aside] = await Promise.all([page.locator("[data-slot=sidebar-inset]").boundingBox(), pane(page).boundingBox()]);
  expect(inset!.x + inset!.width).toBeLessThanOrEqual(aside!.x);
  expect(aside!.x + aside!.width).toBeLessThanOrEqual(1440);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(pane(page).locator("[data-side-pane-full-page]")).toHaveAttribute("href", `${root}/crm/people/${maria}`);
  await shots(page, "person", 1440);

  // Reload keeps it; Back closes it.
  await page.reload();
  await expect(pane(page).locator("[data-side-pane-record=person]")).toContainText("Maria Ionescu");
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people$`));
  await expect(pane(page)).toHaveCount(0);

  // Close returns focus to the button that opened it and leaves no pane in the address; Escape closes too.
  await open.click();
  await expect(pane(page)).toBeVisible();
  await pane(page).getByRole("button", { name: "Close side pane" }).click();
  await expect(pane(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people$`));
  await expect(open).toBeFocused();
  await open.click();
  await expect(pane(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pane(page)).toHaveCount(0);

  // Consumer 2, Campaigns: the list's button opens the campaign summary; the full page link goes to the campaign.
  await page.goto(`${root}/campaigns`);
  await page.getByRole("button", { name: "Open Autumn Welcome in side pane" }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]pane=campaign\\.${campaign}$`));
  await expect(pane(page).locator("[data-side-pane-record=campaign]")).toContainText("Autumn Welcome");
  await expect(pane(page)).toContainText("Conference");
  await shots(page, "campaign", 1440);
  // A pane link works from any page; its full page link opens the record and the pane closes with the navigation.
  await page.goto(`${root}/campaigns?pane=person.${maria}`);
  await expect(pane(page).locator("[data-side-pane-record=person]")).toContainText("Maria Ionescu");
  await pane(page).locator("[data-side-pane-full-page]").click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people/${maria}$`));
  await expect(pane(page)).toHaveCount(0);

  // Fail closed: an unknown record shows no data; a malformed or unknown view opens nothing.
  await page.goto(`${root}/campaigns?pane=person.${randomUUID()}`);
  await expect(pane(page).locator("[data-side-pane-unavailable=missing]")).toBeVisible();
  await expect(pane(page).locator("[data-side-pane-record]")).toHaveCount(0);
  await expect(pane(page).locator("[data-side-pane-full-page]")).toHaveCount(0);
  for (const value of ["person.1", `contact.${maria}`, `campaign.${campaign}.x`]) {
    await page.goto(`${root}/campaigns?pane=${value}`);
    await expect(page.getByRole("heading", { name: "Campaigns", level: 1 })).toBeVisible();
    await expect(pane(page)).toHaveCount(0);
  }

  // Another person's ministry: the same address with this person's record shows nothing of it.
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const stranger = await other.newPage();
  await signIn(stranger);
  const theirs = (await (await post(stranger, "/api/workspaces", { name: "Hope Chapel", audience: "church" })).json()).tenantId as string;
  await stranger.goto(`/workspaces/${theirs}/campaigns?pane=person.${maria}`);
  await expect(pane(stranger).locator("[data-side-pane-unavailable=missing]")).toBeVisible();
  await expect(pane(stranger)).not.toContainText("Maria");
  await stranger.goto(`/workspaces/${theirs}/campaigns?pane=campaign.${campaign}`);
  await expect(pane(stranger).locator("[data-side-pane-unavailable=missing]")).toBeVisible();
  await expect(pane(stranger)).not.toContainText("Autumn");
  // Outside a ministry it never opens.
  await stranger.goto(`/workspaces/${randomUUID()}/campaigns?pane=campaign.${campaign}`);
  await expect(pane(stranger)).toHaveCount(0);
  await other.close();
  expect(errors).toEqual([]);
});

test("phone: the side pane is a full-screen view with the round back button; Back and the button close it", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const { root, maria } = await ministry(page);
  await page.context().addCookies([{ name: "harvest-phone-menu", value: "on", url: origin }]);

  await page.goto(`${root}/campaigns`);
  await expect(page.locator("[data-assistant-open]")).toHaveCount(0);
  const open = page.getByRole("button", { name: "Open Autumn Welcome in side pane" });
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await open.click();
  const sheet = page.getByRole("dialog", { name: "Campaign" });
  await expect(sheet.locator("[data-side-pane-record=campaign]")).toContainText("Autumn Welcome");
  expect(await sheet.boundingBox()).toMatchObject({ x: 0, width: 390 });
  await expect(sheet.locator("nav[aria-label*=readcrumb], [data-slot=breadcrumb]")).toHaveCount(0);
  expect(await smallTouchTargets(page, { scope: "[data-side-pane]" })).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shots(page, "campaign", 390);

  await sheet.getByRole("button", { name: "Back" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${root}/campaigns$`));
  await expect(open).toBeFocused();

  // The browser's Back closes it as well; a reload keeps it.
  await open.click();
  await expect(sheet).toBeVisible();
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Campaign" }).locator("[data-side-pane-record=campaign]")).toContainText("Autumn Welcome");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto(`${root}/crm/people?pane=person.${maria}`);
  const person = page.getByRole("dialog", { name: "Person" });
  await expect(person.locator("[data-side-pane-record=person]")).toContainText("Maria Ionescu");
  expect(await smallTouchTargets(page, { scope: "[data-side-pane]" })).toEqual([]);
  await shots(page, "person", 390);
  await page.goto(`${root}/crm/people?pane=person.${randomUUID()}`);
  await expect(page.getByRole("dialog", { name: "Person" }).locator("[data-side-pane-unavailable=missing]")).toBeVisible();
  await page.goto(`${root}/crm/people?pane=assistant`);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("assistant switch on: the kit side panel shows an honest not-available state and sends nothing", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const { root } = await ministry(page);
  await page.context().addCookies([{ name: "harvest-phone-menu", value: "on", url: origin }, { name: "harvest-assistant-panel", value: "on", url: origin }]);
  await page.goto(`${root}/crm/people`);
  await expect(page.getByRole("grid")).toBeVisible();
  const requests: string[] = [];
  page.on("request", (request) => { if (!["document", "script", "stylesheet", "font", "image"].includes(request.resourceType())) requests.push(`${request.method()} ${request.url()}`); });

  const button = page.locator("[data-assistant-open]");
  await button.click();
  await expect(page).toHaveURL(/[?&]pane=assistant$/);
  const panel = pane(page);
  await expect(panel).toHaveAttribute("data-side-pane-view", "assistant");
  await expect(panel.locator("[data-assistant-unavailable]")).toHaveText("The assistant isn't available yet");
  await expect(panel.getByRole("textbox", { name: "Ask the assistant" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: "Send" })).toBeDisabled();
  await panel.getByRole("button", { name: "New thread" }).click();
  await expect(page.getByRole("menuitem", { name: "No threads yet" })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveAttribute("aria-hidden", "true");
  await shots(page, "assistant", 1440);
  // Nothing leaves the app and nothing is sent: no request to another host and no write of any kind.
  expect(requests.filter((line) => !line.startsWith(`GET ${origin}/`))).toEqual([]);
  await button.click();
  await expect(panel).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/crm/people?pane=assistant`);
  const sheet = page.getByRole("dialog", { name: "Assistant" });
  await expect(sheet.locator("[data-assistant-unavailable]")).toBeVisible();
  expect(await smallTouchTargets(page, { scope: "[data-side-pane]" })).toEqual([]);
  await shots(page, "assistant", 390);
  await sheet.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
