import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// One walk through the older windows in the shared form look (founder, 23 Dec 2026): centred title, round X, no Cancel, no grey sentence, a drawer on the phone.
// Pictures go to audit-shots/ (never committed).
test.use({ deviceScaleFactor: 2, actionTimeout: 20_000 });

const sizes = { computer: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

/** `skip`: axe rules left out for a page, each with its reason at the call. */
async function check(page: Page, name: string, skip: string[] = []) {
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).disableRules(skip).analyze()).violations.map((item) => `${mode} ${item.id}: ${item.nodes[0]?.target}`)).toEqual([]);
    await page.screenshot({ path: `audit-shots/old-windows-${name}-${page.viewportSize()!.width}-${mode}.png` });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "sideways scroll").toBeLessThanOrEqual(0);
}

/** The window's title stands in its middle; on a phone the window is a drawer at the bottom edge, not a white page. */
async function formWindow(page: Page, window: Locator, name: string) {
  await expect(window).toBeVisible();
  await expect(window.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await settleForAxe(page);
  const box = (await window.boundingBox())!, title = (await window.getByRole("heading").first().boundingBox())!;
  expect(Math.abs(title.x + title.width / 2 - (box.x + box.width / 2)), "title in the middle").toBeLessThanOrEqual(2);
  const view = page.viewportSize()!;
  // The shared drawer: a centred window on a computer; on a phone at the bottom edge, with its grip, as tall as what it holds.
  const close = (await window.locator("[data-sheet-dismiss], [data-slot=dialog-close]").first().boundingBox())!;
  expect(Math.min(close.width, close.height)).toBeGreaterThanOrEqual(44);
  if (view.width < 1024) {
    expect(Math.round(box.y + box.height), "at the bottom edge").toBe(view.height);
    expect(box.y, "a drawer, not a full page").toBeGreaterThan(40);
    await expect(window.locator("[data-sheet-grip]")).toBeVisible();
  }
  await check(page, name);
}

/** A tap beside a phone drawer must not throw away what was typed: it asks first. */
async function keeps(page: Page, field: Locator, typed: string) {
  await field.fill(typed);
  await page.mouse.click(195, 12);
  const ask = page.getByRole("alertdialog");
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(ask).toHaveCount(0);
  await expect(field).toHaveValue(typed);
}

for (const [device, size] of Object.entries(sizes)) test(`the older windows in the form look, ${device}`, async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const dialog = page.getByRole("dialog").filter({ visible: true }).last();
  const press = async (name: string | RegExp) => {
    const button = page.getByRole("button", { name }).or(page.getByRole("menuitem", { name })).filter({ visible: true });
    const more = page.locator("[data-phone-more], [data-pipeline-phone-actions] button").filter({ visible: true });
    await expect(button.first().or(more.first()).first()).toBeVisible();
    if (!await button.count()) await more.first().click();
    await button.first().click();
  };
  const ready = async (path: string) => { await page.goto(path); await page.waitForLoadState("networkidle"); };

  await page.setViewportSize(size);
  if (device === "computer") await test.step("Settings on the computer", async () => {
    await ready(`${root}/home?settings=connections`);
    const settings = page.locator("[data-settings-dialog]");
    await expect(settings.getByRole("tab", { name: "Ministry" })).toHaveAttribute("aria-selected", "true");
    await expect(settings.locator("[data-settings-views] [data-chip]")).toHaveCount(2);
    await expect(settings.locator(".st-intro")).toHaveCount(0);
    const box = (await settings.boundingBox())!, title = (await settings.getByRole("heading", { name: "Settings" }).boundingBox())!;
    expect(Math.abs(title.x + title.width / 2 - (box.x + box.width / 2)), "title in the middle").toBeLessThanOrEqual(2);
    await expect(settings.locator("[data-settings-side-search] ~ svg, svg + [data-settings-side-search]")).toHaveCount(1);
    await check(page, "settings");
    await settings.getByRole("tab", { name: "Ministry" }).press("ArrowRight");
    await expect(settings.getByRole("tab", { name: "Personal" })).toHaveAttribute("aria-selected", "true");
  });

  {
    await test.step(`new community, ${device}`, async () => {
      await ready(`${root}/communities?create=community`);
      // The address opens the window itself, a moment after the page is ready.
      await expect(dialog).toBeVisible({ timeout: 30_000 });
      await formWindow(page, dialog, "community");
    });
    await test.step(`new folder, ${device}`, async () => {
      await ready(`${root}/docs`);
      await press("New folder");
      await formWindow(page, dialog, "folder");
      if (size.width < 1024) await keeps(page, dialog.getByLabel("Folder name"), "Sermons");
    });
    await test.step(`new pipeline and stage, ${device}`, async () => {
      await ready(`${root}/crm/settings/pipelines`);
      await press(/New pipeline/);
      await formWindow(page, dialog, "pipeline");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await press(/Add stage/);
      await formWindow(page, dialog, "stage");
    });
    await test.step(`new journey card, ${device}`, async () => {
      await ready(`${root}/crm/pipelines`);
      await press(/^(Add journey card|New journey card|New deal)$/);
      await formWindow(page, dialog, "journey-card");
      if (size.width < 1024) await keeps(page, dialog.locator("#deal-name"), "Baptism class");
    });
    await test.step(`sources, ${device}`, async () => {
      await ready(`${root}/files`);
      await press("Sources");
      await formWindow(page, dialog, "sources");
    });
    await test.step(`personal event, ${device}`, async () => {
      await ready("/account/calendar");
      await press("New reminder");
      await formWindow(page, dialog, "personal-event");
    });
    await test.step(`church filters, ${device}`, async () => {
      await ready("/account/churches");
      await press(/^Filters/);
      await expect(dialog.getByRole("button", { name: "Show results" })).toBeVisible();
      await formWindow(page, dialog, "church-filters");
    });
    await test.step(`new field, ${device}`, async () => {
      await ready(`${root}/crm/settings/fields`);
      await press(/New field/);
      await formWindow(page, dialog, "field");
      if (size.width < 1024) await keeps(page, dialog.locator("#field-label"), "Baptism date");
    });
    await test.step(`filters, ${device}`, async () => {
      await ready(`${root}/crm/people`);
      await press(/^(Filters|Sort & filter)/);
      // On a phone the filter button opens the list's own sheet; its "Sort & filter" line leads on to "More filters".
      if (size.width < 1024) {
        await dialog.getByRole("button", { name: "Sort & filter" }).click();
        await dialog.getByRole("button", { name: "More filters" }).click();
      } else if (await page.getByRole("button", { name: /More filters/ }).filter({ visible: true }).count()) await press(/More filters/);
      await expect(dialog.getByRole("button", { name: "Show results" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Clear", exact: true })).toBeVisible();
      await expect(dialog.getByRole("button", { name: /^(Cancel|Apply filter|Clear all)$/ })).toHaveCount(0);
      await expect(dialog.getByRole("option", { name: /(Text|Relation|Yes \/ no)$/ })).toHaveCount(0);
      if (size.width < 1024) {
        const sheet = (await dialog.boundingBox())!, done = (await dialog.getByRole("button", { name: "Show results" }).boundingBox())!;
        expect(sheet.y + sheet.height - (done.y + done.height), "the buttons stand at the foot").toBeLessThanOrEqual(48);
      }
      await check(page, "filters");
    });
    for (const [path, name] of [["serving", "serving"], ["prayer", "prayer"], ["calendar", "calendar"]] as const) await test.step(`empty ${name}, ${device}`, async () => {
      await ready(`/account/${path}`);
      const tile = page.locator("[data-slot=empty-icon]").filter({ visible: true });
      await expect(tile).toHaveCount(1);
      expect((await tile.boundingBox())!.width, "the app's tile").toBeGreaterThanOrEqual(56);
      // Neither is these empty screens': "region" is one screen-reader label of the personal rail outside every landmark, and the other is the calendar's day
      // strip (it shows "S 20" and is named "Sunday, December 20").
      await check(page, name, ["region", "label-content-name-mismatch"]);
    });
  }
});
