import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// Unsaved typing on desktop survives the ways out that are not a link click: the Ctrl+K search answered with Enter, and the sidebar ministry switcher.
test.skip(!unifiedNavOn, "the desktop search ships with the unified menu");

test("desktop: Ctrl+K and Enter, and the switcher, ask before unsaved typing is lost", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const form = `/workspaces/${tenant}/church-profile`;
  await page.goto(form);
  const description = page.getByLabel("Description", { exact: true }), question = page.getByRole("alertdialog");
  const dirty = async () => {
    await expect(description).toBeVisible();
    // The field is drawn before the page is interactive, so a fill can be lost: repeat it until the save bar shows.
    await expect(async () => {
      await description.fill("Typed and not saved");
      await expect(page.getByRole("button", { name: "Discard" })).toBeVisible({ timeout: 2_000 });
    }).toPass();
  };
  const search = async () => {
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog");
    await palette.getByRole("combobox").fill("people");
    await expect(palette.locator("[cmdk-item]").filter({ hasText: "People" }).first()).toBeVisible();
    await page.keyboard.press("Enter");
  };

  await dirty();
  await search();
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Stay" }).click();
  await expect(question).toBeHidden();
  await expect(page).toHaveURL(new RegExp("/church-profile$"));
  await expect(description).toHaveValue("Typed and not saved");

  // The switcher's "All ministries" from the keyboard.
  await page.locator("[data-ministry-header]").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "All ministries" }).focus();
  await page.keyboard.press("Enter");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Stay" }).click();
  await expect(description).toHaveValue("Typed and not saved");

  await search();
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Leave" }).click();
  await expect(page).not.toHaveURL(new RegExp("/church-profile$"));
});
