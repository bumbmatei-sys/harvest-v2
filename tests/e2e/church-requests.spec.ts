import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06: a person asks a listed church to visit, the church answers, the person takes it back; staff see reports. Screenshots go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

async function audit(page: Page, name: string, scheme: string) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} ${width} horizontal scroll`).toBe(true);
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

for (const scheme of ["light", "dark"] as const) {
  test(`a person asks to visit, the church answers, the person withdraws, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const church = `Harbor Chapel ${randomUUID().slice(0, 4)}`;
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, `cr-${randomUUID()}@example.invalid`);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: church, audience: "church" } })).json()).tenantId as string;
    expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: church, visibility: "public" } },
      locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] } })).ok()).toBe(true);
    expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true } })).ok()).toBe(true);
    const admin = await discoverAdmin();
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    try {
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      const person = await context.newPage();
      await person.emulateMedia({ colorScheme: scheme });
      await signIn(person, `cr-${randomUUID()}@example.invalid`);
      const sent = await person.request.post(`/api/account/churches/${tenant}/inquiry`, { headers, data: { purpose: "visit", message: "May I visit on Sunday?", shareEmail: true } });
      expect(sent.ok(), await sent.text()).toBe(true);

      await page.goto(`/workspaces/${tenant}/church-profile`);
      await page.locator("[data-requests-link]").click();
      const request = page.locator("[data-church-requests] [data-request]");
      await expect(request).toContainText("May I visit on Sunday?");
      await audit(page, "church-requests", scheme);
      await request.getByLabel("Reply (optional)").fill("Yes, at ten.");
      await request.getByRole("button", { name: "Accept" }).click();
      await expect(request).toContainText("Accepted");

      await person.goto("/account/churches");
      const mine = person.locator("[data-my-requests]");
      await expect(mine).toContainText("Yes, at ten.");
      await expect(mine).toContainText(church);
      await audit(person, "my-requests", scheme);
      await mine.getByRole("button", { name: "Withdraw" }).click();
      await expect(mine).toHaveCount(0);

      // Staff: an invitation reported by a minister is listed and can be marked decided.
      const staff = `cr-staff-${randomUUID()}@example.invalid`;
      const staffContext = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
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
