import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06: a person asks a listed church to visit, the church answers, the person takes it back; staff see reports. Screenshots go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

/** Both widths, unless a drawer is open: crossing 1024px swaps it for a dialog. */
async function audit(page: Page, name: string, scheme: string, widths = [390, 1440]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} ${width} horizontal scroll`).toBe(true);
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled", scale: "device" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

for (const scheme of ["light", "dark"] as const) {
  test(`a person asks to visit, the church answers, the person withdraws, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const church = `Harbor Chapel ${randomUUID().slice(0, 4)}`;
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, `cr-${randomUUID()}@example.invalid`);
    expect((await page.request.put("/api/account/profile", { headers, data: { name: "Ruth Lane", locale: null, cityRegion: null } })).ok()).toBe(true);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: church, audience: "church" } })).json()).tenantId as string;
    expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: church, visibility: "public" }, phone: { value: "555-0100", visibility: "public" } },
      locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] } })).ok()).toBe(true);
    expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
    const admin = await discoverAdmin();
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
    try {
      // Not verified yet: the ministry receives nothing, so Inbox has no Requests row.
      await page.setViewportSize({ width: 1440, height: 900 });
      const answered = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/inquiries"));
      await page.goto(`/workspaces/${tenant}/home`);
      expect(await (await answered).json()).toEqual({ open: null });
      await page.getByRole("button", { name: "Show Inbox sections" }).click();
      await expect(page.getByRole("link", { name: /^Requests/ })).toHaveCount(0);
      await page.setViewportSize({ width: 390, height: 844 });
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      const person = await context.newPage();
      await person.emulateMedia({ colorScheme: scheme });
      await signIn(person, `cr-${randomUUID()}@example.invalid`);
      expect((await person.request.put("/api/account/profile", { headers, data: { name: "Daniel Okoro", locale: null, cityRegion: null } })).ok()).toBe(true);
      // Sent through the church's page: the menu, the form, a check, then Send.
      await person.goto(`/account/churches/${tenant}`);
      const profile = person.locator("[data-church-page]");
      await profile.getByRole("button", { name: "More" }).click();
      await person.getByRole("menuitem", { name: "Ask to visit" }).click();
      const form = person.locator("[data-ask-church]");
      await form.getByLabel("Date").fill(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
      await form.getByLabel("Message").fill("May I visit on Sunday?");
      await form.getByLabel("Share my email").click();
      await audit(person, "ask-visit", scheme, [390]);
      await form.getByRole("button", { name: "Check before sending" }).click();
      await audit(person, "ask-check", scheme, [390]);
      await form.getByRole("button", { name: "Send" }).click();
      await expect(profile.locator("[data-request]")).toContainText("Waiting");
      await expect(profile.getByRole("button", { name: "Contact", exact: true })).toHaveCount(0);
      await audit(person, "church-asked", scheme);

      // The Inbox shows Requests with the number waiting.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/workspaces/${tenant}/home`);
      await page.getByRole("button", { name: "Show Inbox sections" }).click();
      await page.getByRole("link", { name: "Requests (1)" }).click();
      await page.setViewportSize({ width: 390, height: 844 });
      const request = page.locator("[data-church-requests] [data-request]");
      await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/requests$`));
      await expect(request).toContainText("May I visit on Sunday?");
      await audit(page, "church-requests", scheme);
      await request.getByLabel("Reply (optional)").fill("Yes, at ten.");
      await request.getByRole("button", { name: "Accept" }).click();
      await expect(request).toContainText("Accepted");

      await person.goto("/account/churches");
      // On a phone the list is in the drawer over the map.
      const openList = person.getByRole("button", { name: "List", exact: true });
      const filters = person.getByRole("button", { name: /^Filters/ }).filter({ visible: true }).first();
      // Where the map cannot load the list takes its place, and the button can go just as it is pressed.
      await expect(async () => {
        if (await openList.isVisible()) await openList.click({ timeout: 2_000 });
        await expect(filters).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await filters.click();
      await person.locator("[data-church-filters]").getByLabel("Show", { exact: true }).selectOption("requests");
      await person.locator("[data-church-filters]").getByRole("button", { name: "Show results" }).click();
      const mine = person.locator("[data-my-requests]").filter({ visible: true });
      await expect(mine).toContainText("Yes, at ten.");
      await expect(mine).toContainText(church);
      await audit(person, "my-requests", scheme, [390]);
      await mine.getByRole("button", { name: new RegExp(`More for ${church}`) }).click();
      await person.getByRole("menuitem", { name: "Withdraw" }).click();
      await person.getByRole("alertdialog").getByRole("button", { name: "Withdraw" }).click();
      await expect(person.locator("[data-my-requests]")).toHaveCount(0);
      // The other question is in the page's menu; the Contact card has no button of the same name.
      await person.goto(`/account/churches/${tenant}`);
      await expect(profile.getByRole("button", { name: "Contact", exact: true })).toHaveCount(0);
      await profile.getByRole("button", { name: "More" }).click();
      await person.getByRole("menuitem", { name: "Contact", exact: true }).click();
      await expect(form.getByLabel("Date")).toHaveCount(0);
      await person.keyboard.press("Escape");

      // Staff: an invitation reported by a minister is listed and can be marked decided.
      const staff = `cr-staff-${randomUUID()}@example.invalid`;
      const staffContext = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
      const reviewer = await staffContext.newPage();
      await reviewer.emulateMedia({ colorScheme: scheme });
      await signIn(reviewer, staff);
      await admin.grantStaff(staff, "admin");
      const marker = `Reported words ${randomUUID().slice(0, 6)}`;
      await admin.q(`insert into minister_profiles (user_id, display_name, adult_confirmed_at, visibility, roles) select id, 'Report Target', now(), 'hidden', '{teacher}' from users where email = $1`, [staff]);
      await admin.q(`insert into inquiries (minister_id, sender_tenant_id, sender_name, message, report_reason, reported_at) select m.id, $2, $3, $4, 'safety', now() from minister_profiles m join users u on u.id = m.user_id where u.email = $1`, [staff, tenant, church, marker]);
      await reviewer.goto("/platform/directory");
      const report = reviewer.locator("[data-report]").filter({ hasText: marker });
      await expect(report).toBeVisible();
      await audit(reviewer, "staff-reports", scheme);
      await report.getByRole("button", { name: "Mark decided" }).click();
      await expect(report).toHaveCount(0);
      await staffContext.close();
    } finally {
      await admin.end();
      await context.close();
    }
  });
}
