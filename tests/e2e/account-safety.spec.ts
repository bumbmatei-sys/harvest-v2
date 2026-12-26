import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { kitScale } from "./helpers/kit-shots";

// Blocked people, signed-in devices and "limit reached", phone and computer, light and dark. The database rules are covered by the integration
// tests; the lists are stubbed here so the pictures show the drawn cases.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: kitScale });
const evidence = "docs/screenshots/account-safety";

async function pictures(page: Page, name: string, within: string) {
  for (const [label, width, height] of [["phone", 390, 844], ["computer", 1440, 900]] as const) for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    // The page follows the device's light or dark while open; wait for it before the picture.
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include(within).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("blocked people, signed-in devices and the limit sheet", async ({ page }) => {
  test.setTimeout(600000);
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const created = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } });
  const tenant = (await created.json()).tenantId as string;
  const dialog = "[data-settings-dialog]";

  // The real list first: this browser is the one device, and it is marked.
  await page.goto("/account/profile?settings=security/devices");
  await expect(page.locator('[data-device="this"]')).toBeVisible();
  await expect(page.locator('[data-device="this"]')).toContainText("Active now");

  const yesterday = new Date(Date.now() - 86_400_000).toISOString();
  let devices = [
    { id: "1", current: true, lastUsed: new Date().toISOString(), system: "iPhone", browser: "Safari", handheld: true },
    { id: "2", current: false, lastUsed: yesterday, system: "Mac", browser: "Chrome", handheld: false },
    { id: "3", current: false, lastUsed: "2026-12-03T10:00:00.000Z", system: "Windows", browser: "Edge", handheld: false },
  ];
  const sent: unknown[] = [];
  await page.route("**/api/account/devices", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { devices } });
    const body = route.request().postDataJSON() as { id?: string; others?: boolean };
    sent.push(body);
    devices = devices.filter((device) => device.current || (!body.others && device.id !== body.id));
    return route.fulfill({ json: { ok: true } });
  });
  await page.reload();
  await expect(page.locator('[data-device="other"]')).toHaveCount(2);
  await pictures(page, "devices", dialog);
  await page.getByRole("button", { name: "Sign out Mac, Chrome" }).click();
  await expect(page.locator('[data-device="other"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Sign out everywhere else" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator('[data-device="other"]')).toHaveCount(0);
  expect(sent).toEqual([{ id: "2" }, { others: true }]);

  let people = [{ userId: "d", name: "Dan Obi", community: "Grace Young Adults", slug: "young-adults" }, { userId: "k", name: "K. Morrow", community: "City prayer", slug: "city-prayer" }];
  await page.route("**/api/account/blocked", (route) => route.fulfill({ json: { people } }));
  await page.route("**/api/communities/*/chat/dms/blocks", (route) => { sent.push([route.request().method(), route.request().postDataJSON()]); return route.fulfill({ json: { outcome: "ok" } }); });
  await page.goto("/account/profile?settings=privacy/blocked");
  await expect(page.locator("[data-blocked-person]")).toHaveCount(2);
  await pictures(page, "blocked", dialog);
  sent.length = 0;
  await page.getByRole("button", { name: "Unblock Dan Obi in Grace Young Adults" }).click();
  await expect(page.locator("[data-blocked-person]")).toHaveCount(1);
  expect(sent).toEqual([["DELETE", { targetUserId: "d" }]]);
  people = [];
  await page.reload();
  await expect(page.getByText("You haven't blocked anyone.")).toBeVisible();

  // The limit sheet, from any API refusal; the owner sees the plans and, for social accounts, the way to remove one.
  await page.route("**/api/limit-probe", (route) => route.fulfill({ status: 403, json: { error: "limit", details: { reason: "plan_limit", meter: "socialAccounts", limit: 3, used: 3 } } }));
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await page.evaluate(() => fetch("/api/limit-probe"));
  const sheet = page.getByRole("dialog", { name: "You've reached your limit" });
  await expect(sheet).toContainText("3 of 3");
  await expect(sheet.getByRole("button", { name: "See plans" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Remove an account" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Close" })).not.toBeFocused();
  await pictures(page, "limit", "[data-plan-limit-dialog]");
  await sheet.getByRole("button", { name: "Remove an account" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(dialog)).toBeVisible();
});
