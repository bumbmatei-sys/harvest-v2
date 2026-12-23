import { randomUUID } from "node:crypto";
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
  // A campaign landing page's editor: typed words held until saved, inside the normal sidebar.
  const made = async (path: string, data: object, extra: Record<string, string> = {}) => {
    const response = await page.request.post(path, { headers: { origin, ...extra }, data });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()).id as string;
  };
  const campaign = await made(`/api/workspaces/${tenant}/campaigns`, { name: "Welcome Evening", type: "conference" }, { "Idempotency-Key": randomUUID() });
  const root = `/workspaces/${tenant}/campaigns/${campaign}/connect`;
  const version = await made(`/api${root}/forms`, { name: "Synthetic invitation preset", notice: "Synthetic test notice only", retentionDays: 1, purposes: ["newsletter", "outreach_follow_up", "account_communications"], definition: { kind: "connect-intake-v2", syntheticOnly: true, preferredName: true, followUpChannel: "email" } });
  const link = await made(`/api${root}/links`, { label: "Screen A", formVersionId: version });
  const form = `${root}/${link}/landing`;
  await page.goto(form);
  const description = page.getByLabel("Welcome heading (optional)", { exact: true }), question = page.getByRole("alertdialog");
  const dirty = async () => {
    await expect(description).toBeVisible();
    // The field is drawn before the page is interactive, so a fill can be lost: repeat it until the page asks before closing.
    await expect(async () => {
      await description.fill("");
      await description.fill("Typed and not saved");
      expect(await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })))).toBe(true);
    }).toPass({ timeout: 30_000 });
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
  await question.getByRole("button", { name: /^(Stay|Keep editing)$/ }).click();
  await expect(question).toBeHidden();
  await expect(page).toHaveURL(new RegExp("/landing$"));
  await expect(description).toHaveValue("Typed and not saved");

  // The switcher's "All ministries" from the keyboard.
  await page.locator("[data-ministry-header]").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "All ministries" }).focus();
  await page.keyboard.press("Enter");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: /^(Stay|Keep editing)$/ }).click();
  await expect(description).toHaveValue("Typed and not saved");

  await search();
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: /^Leave/ }).click();
  await expect(page).not.toHaveURL(new RegExp("/landing$"));
});
