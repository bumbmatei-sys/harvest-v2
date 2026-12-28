import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { openAccountMenu } from "./helpers/account-menu";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { kitScale } from "./helpers/kit-shots";

// Closing a ministry, the screens (U10-10, docs/design/reference/close-ministry). Screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: kitScale });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const widths = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;

async function shot(page: Page, name: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); const size = page.viewportSize()!; await page.screenshot({ path: `${shots}/${name}-${size.width}.png`, animations: "disabled" }); }
}
async function person(browser: Browser, viewport: (typeof widths)[number], scheme: "light" | "dark") {
  const context = await browser.newContext({ baseURL: origin, viewport, reducedMotion: "reduce", colorScheme: scheme, deviceScaleFactor: kitScale });
  const page = await context.newPage();
  return { context, page, email: await signIn(page) };
}

for (const scheme of ["light", "dark"] as const) for (const viewport of widths) {
  test(`the owner closes a ministry, members are told, and the owner keeps it, ${viewport.width} ${scheme}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const owner = await person(browser, viewport, scheme), member = await person(browser, viewport, scheme), page = owner.page;
    const admin = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
    await admin.connect();
    try {
      const name = "Grace  Church", shown = "Grace Church";
      const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
      expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email: member.email, role: "member" } })).status()).toBe(200);
      const starts = new Date(Date.now() + 5 * 86_400_000).toISOString(), ends = new Date(Date.now() + 5 * 86_400_000 + 3_600_000).toISOString();
      const event = { id: randomUUID() };
      expect((await page.request.put(`/api/workspaces/${tenant}/events/${event.id}`, { headers, data: { version: 0, title: "Youth night", description: "", timeZone: "Europe/Bucharest", capacity: null, reminderMinutes: null, joinUrl: null, startsAt: starts, endsAt: ends } })).ok()).toBe(true);
      expect((await page.request.patch(`/api/workspaces/${tenant}/events/${event.id}`, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);

      await page.goto(`/workspaces/${tenant}/crm/people?settings=data/danger`);
      await expect(page.locator("[data-hydrated=true]")).toBeVisible();
      const row = page.locator('[data-settings-row="close-ministry"]');
      await expect(row).toContainText("Only you, the owner");
      await shot(page, `row-${scheme}`);
      await row.click();
      const what = page.locator('[data-settings-screen="data/close"]');
      for (const text of ["Stops today", "You can change your mind", "Does not come back if you keep it", "Scheduled articles", "Erased for good", "Posts already on other sites stay there."]) await expect(what).toContainText(text);
      await shot(page, `what-${scheme}`);
      await what.getByRole("button", { name: "Continue", exact: true }).click();
      const sheet = page.locator("[data-closing-sheet=close]");
      const close = sheet.getByRole("button", { name: "Close this ministry", exact: true });
      await expect(close).toBeDisabled();
      await sheet.getByRole("textbox").fill(shown);
      await shot(page, `confirm-${scheme}`);
      await close.click();

      const closed = page.locator("[data-closed-ministry=owner]");
      await expect(closed.getByRole("heading", { name: `${name} is closed` })).toBeVisible();
      await expect(closed).toContainText("30 days left to change your mind");
      await shot(page, `closing-${scheme}`);

      await member.page.goto(`/workspaces/${tenant}/home`);
      const told = member.page.locator("[data-closed-ministry=member]");
      await expect(told.getByRole("heading", { name: `${name} is closing` })).toBeVisible();
      await expect(told.getByRole("link", { name: "Your courses and downloads" })).toBeVisible();
      await expect(told.getByRole("button", { name: "Keep this ministry" })).toHaveCount(0);
      await shot(member.page, `member-${scheme}`);

      // The switcher lists a closing ministry for its owner only.
      expect(await (await member.page.request.get("/api/workspaces?closing=1")).json()).toEqual([]);

      // The only owner who deletes their account now is told what that means.
      await page.goto("/account/delete");
      await expect(page.locator("[data-closing-sole]")).toContainText("After this, nobody can keep it.");

      // Coming back the next day: the sign-in is old, so keeping asks for it again first.
      await admin.query("update sessions set created_at = now() - interval '20 minutes' where user_id = (select id from users where email = $1)", [owner.email]);
      // With no open ministry left, the start address leads the owner back to the closing one.
      await page.goto("/");
      await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/home$`));
      await closed.getByRole("button", { name: "Keep this ministry" }).click();
      const keep = page.locator("[data-closing-sheet=keep]");
      await expect(keep.getByRole("button", { name: "Sign in and keep it" })).toBeVisible();
      await shot(page, `keep-${scheme}`);
      await admin.query("update sessions set created_at = now() where user_id = (select id from users where email = $1)", [owner.email]);
      await page.reload();
      await closed.getByRole("button", { name: "Keep this ministry" }).click();
      await keep.getByRole("button", { name: "Keep this ministry" }).click();

      const welcome = page.locator("[data-welcome-back]");
      await expect(welcome.getByRole("heading", { name: "Welcome back" })).toBeVisible();
      const kept = welcome.locator(`[data-kept-event="${event.id}"]`);
      await expect(kept).toContainText("Youth night");
      await shot(page, `kept-${scheme}`);
      // Done too early is not the end of it: the Danger zone keeps a way back while an event can still be put back.
      await welcome.getByRole("button", { name: "Done", exact: true }).last().click();
      await page.goto(`/workspaces/${tenant}/crm/people?settings=data/danger`);
      const again = page.locator('[data-settings-row="cancelled-events"]');
      await expect(again).toContainText("1 event you can put back");
      await shot(page, `again-row-${scheme}`);
      // A list that does not load says so and offers another try.
      let fail = true;
      await page.route(`**/api/workspaces/${tenant}/closing`, (route) => fail ? route.fulfill({ status: 500, body: "{}" }) : route.continue());
      await again.click();
      await expect(welcome.getByRole("alert")).toContainText("could not load");
      fail = false;
      await welcome.getByRole("button", { name: "Try again" }).click();
      await kept.getByRole("button", { name: "Put back Youth night" }).click();
      await expect(kept.getByRole("status")).toHaveText("Back");
      await welcome.getByRole("button", { name: "Done", exact: true }).last().click();
      await expect(welcome).toHaveCount(0);
      await expect(page).not.toHaveURL(/kept=1/);
    } finally { await admin.end(); await owner.context.close(); await member.context.close(); }
  });
}

test("an owner with another open ministry finds the closing one from its notice and from the switcher", async ({ page }) => {
  const owner = await signIn(page);
  const closing = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const second = await (await page.context().browser()!.newContext({ baseURL: origin })).newPage();
  await signIn(second);
  const elsewhere = (await (await second.request.post("/api/workspaces", { headers, data: { name: "Hope Chapel", audience: "church" } })).json()).tenantId as string;
  expect((await second.request.put(`/api/workspaces/${elsewhere}/members`, { headers, data: { email: owner, role: "member" } })).status()).toBe(200);
  expect((await page.request.post(`/api/workspaces/${closing}/closing`, { headers, data: { name: "Grace Church" } })).status()).toBe(200);
  const guest = page;
  await guest.goto("/account/notifications");
  await guest.getByRole("link", { name: /Grace Church/ }).first().click();
  await expect(guest.locator("[data-closed-ministry=owner]")).toBeVisible();

  // Without the notice too: the ministry switcher lists it under the open ones, in a ministry and in the personal app.
  await guest.goto(`/workspaces/${elsewhere}/home`);
  await expect(guest.locator("[data-hydrated=true]")).toBeVisible();
  await guest.getByRole("button", { name: "Account menu" }).first().click();
  await expect(guest.locator("[data-closing-row]")).toContainText("Closing, 30 days left");
  await expect(guest.locator("[data-closing-row]")).toContainText("Grace Church");
  await shot(guest, "switcher-desktop");
  await guest.setViewportSize({ width: 390, height: 844 });
  await guest.goto("/account/communities");
  await (await openAccountMenu(guest)).getByRole("button", { name: /^Switch account/ }).click();
  const menu = guest.locator("[data-phone-switcher]");
  await expect(menu.locator("[data-closing-row]")).toContainText("Closing, 30 days left");
  await shot(guest, "switcher-phone");
  await menu.locator("[data-closing-row]").click();
  await expect(guest).toHaveURL(new RegExp(`/workspaces/${closing}/home$`));
  await expect(guest.locator("[data-closed-ministry=owner]")).toBeVisible();
});
