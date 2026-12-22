import AxeBuilder from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Founder, 22 Dec 2026: from 1024px the ••• actions open as a small panel at the button (People adds its own controls to it, so it is a popover) and Customize Home as a centred dialog; phones keep the bottom sheet.
// Synthetic data only.
test("the ••• actions and Customize Home: a sheet on a phone, a menu and a dialog on desktop", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const more = page.locator("[data-phone-more]").filter({ visible: true }).first(), sheet = page.locator("[data-slot=phone-sheet]"), menu = page.locator("[data-slot=popover-content]"), dialog = page.locator("[data-slot=dialog-content]");
  const clean = async (name: string) => { await settleForAxe(page); expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id), name).toEqual([]); await page.screenshot({ path: `audit-shots/${name}.png` }); };

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await more.click();
  await expect(sheet).toBeVisible();
  await expect(menu).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  // Server rendered as the sheet's button; the desktop one takes its place once the page knows its width.
  await expect(more).toHaveAttribute("data-slot", "popover-trigger");
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(sheet).toHaveCount(0);
  const button = (await more.boundingBox())!, box = (await menu.boundingBox())!;
  expect(box.width).toBeLessThan(300);
  expect(Math.abs(box.x + box.width - (button.x + button.width))).toBeLessThan(2);
  await clean("desktop-more-menu-1440");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();

  await page.goto(`/workspaces/${tenant}/home?customize=1`);
  await expect(dialog.getByRole("heading", { name: "Customize Home" })).toBeVisible();
  await expect(sheet).toHaveCount(0);
  const middle = (await dialog.boundingBox())!;
  expect(Math.abs(middle.x + middle.width / 2 - 720)).toBeLessThan(3);
  await clean("desktop-customize-1440");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/home?customize=1`);
  await expect(sheet).toBeVisible();
  await expect(dialog).toHaveCount(0);
});
