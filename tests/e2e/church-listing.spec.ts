import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06-01: an owner claims the church's listing, Harvest staff check it, a person saves, shares and reports it. Screenshots go to audit-shots/.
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
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true, animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

for (const scheme of ["light", "dark"] as const) {
  test(`claiming, checking, saving and reporting a church listing, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const admin = await discoverAdmin();
    const context = async () => (await browser.newContext({ baseURL: origin, colorScheme: scheme, reducedMotion: "reduce", viewport: { width: 390, height: 844 } })).newPage();
    try {
      const owner = await context(), staff = await context();
      await page.emulateMedia({ colorScheme: scheme });
      await signIn(owner, `cl-${randomUUID()}@example.invalid`);
      const name = `Claim Chapel ${randomUUID().slice(0, 8)}`;
      const id = (await (await owner.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
      const open = (value: unknown) => ({ value, visibility: "public" });
      expect((await owner.request.put(`/api/workspaces/${id}/profile`, { headers, data: { version: 0, published: true, fields: { name: open(name) },
        locations: [{ name: "Hall", address1: "1 Example Road", city: "Valletta", country: "Malta", primary: true, visibility: "public" }] } })).ok()).toBe(true);

      await owner.goto(`/workspaces/${id}/home?settings=ministry/church`);
      const card = owner.locator("[data-church-listing]");
      await expect(card).toHaveAttribute("data-church-listing", "off");
      await card.getByLabel("Website address").fill("church.example.invalid");
      await expect(card.getByRole("button", { name: "Send for review" })).toBeDisabled();
      await card.getByRole("checkbox").click();
      await audit(owner, "church-listing-claim", scheme);
      await card.getByRole("button", { name: "Send for review" }).click();
      await expect(card).toHaveAttribute("data-church-listing", "pending");

      const email = `cl-staff-${randomUUID()}@example.invalid`;
      await signIn(staff, email);
      await admin.grantStaff(email, "admin");
      await staff.goto("/platform/churches");
      const row = staff.locator(`[data-staff-church="${id}"]`);
      await expect(row).toContainText("church.example.invalid");
      await audit(staff, "church-staff-waiting", scheme);
      await row.getByRole("button", { name: "Verify" }).click();
      await expect(row).toHaveCount(0);
      await owner.reload();
      await expect(card).toHaveAttribute("data-church-listing", "listed");
      for (const button of await card.getByRole("button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await audit(owner, "church-listing-listed", scheme);

      // Near the end of the year: the owner is reminded on the ministry page and in one line on Home.
      await admin.q("update church_directory_entries set verified_at = now() - interval '11 months 15 days' where tenant_id = $1", [id]);
      await owner.reload();
      await expect(card).toHaveAttribute("data-church-listing", "due");
      await audit(owner, "church-listing-due", scheme);
      await owner.goto(`/workspaces/${id}/home`);
      await expect(owner.getByRole("link", { name: /Confirm your church listing/ }).filter({ visible: true })).toBeVisible();
      await audit(owner, "church-listing-home", scheme);
      await expect(owner.getByRole("link", { name: /Confirm your church listing/ }).filter({ visible: true })).toBeVisible();
      await owner.goto(`/workspaces/${id}/home?settings=ministry/church`);
      await card.getByRole("button", { name: "Details are still correct" }).click();
      await expect(card).toHaveAttribute("data-church-listing", "listed");

      // A changed address keeps the listing and queues it for staff again.
      const version = (await (await owner.request.get(`/api/workspaces/${id}/profile`)).json()).version as number;
      expect((await owner.request.put(`/api/workspaces/${id}/profile`, { headers, data: { version, locations: [{ name: "Hall", address1: "2 Other Road", city: "Valletta", country: "Malta", primary: true, visibility: "public" }] } })).ok()).toBe(true);
      await staff.reload();
      await expect(row.locator("[data-staff-church-changed]")).toBeVisible();
      await audit(staff, "church-staff-changed", scheme);
      await row.getByRole("button", { name: "Approve change" }).click();
      await expect(row).toHaveCount(0);

      await signIn(page, `cl-${randomUUID()}@example.invalid`);
      await page.goto(`/account/churches/${id}`);
      const primary = page.locator("[data-church-primary]"), more = async (item: string) => {
        await primary.getByRole("button", { name: "More" }).click();
        await page.getByRole("menuitem", { name: item }).click();
      };
      await more("Follow church");
      await more("Report this listing");
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Details").fill("The hall has closed.");
      await audit(page, "church-listing-report", scheme);
      await dialog.getByRole("button", { name: "Send report" }).click();
      await expect(dialog).toHaveCount(0);

      await staff.getByRole("button", { name: "Reported", exact: true }).click();
      // A second tap on the chosen chip keeps the list.
      await expect(staff.locator("[data-staff-church]").first()).toBeVisible();
      await staff.getByRole("button", { name: "Reported", exact: true }).click();
      await expect(staff.locator("[data-staff-church]").first()).toBeVisible();
      await expect(row).toContainText("The hall has closed.");
      await row.getByRole("button", { name: "Suspend" }).click();
      await staff.getByRole("dialog").getByRole("textbox").fill("The church has closed.");
      await staff.getByRole("dialog").getByRole("button", { name: "Suspend" }).click();
      await expect(row).toHaveCount(0);
      await owner.reload();
      await expect(card).toHaveAttribute("data-church-listing", "suspended");
      await expect(card).toContainText("The church has closed.");
    } finally { await admin.end(); }
  });
}
