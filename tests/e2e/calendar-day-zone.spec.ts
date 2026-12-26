import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

// The shared calendar (ui/calendar.tsx): the number a person clicks is the day that is chosen and saved, east and west of Greenwich.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const releaseAfter = releaseSocialConnectionsAfterEach();

const month = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
const inWords = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(`${iso}T12:00:00Z`));
const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Goes to the month of `iso` and returns the button a person would press: the one in that month that shows its number. */
async function dayButton(calendar: Locator, iso: string) {
  const shown = async () => (await calendar.locator(".rdp-month_caption").first().innerText()).trim();
  const wanted = inWords(iso, { month: "long", year: "numeric" });
  for (let step = 0; step < 30 && (await shown()) !== wanted; step++) {
    const [name, year] = (await shown()).split(" ");
    const at = Number(year) * 12 + new Date(`${name} 1, 2000`).getMonth() + 1;
    await calendar.getByRole("button", { name: at < month(iso) ? /next month/i : /previous month/i }).click();
  }
  await expect(calendar.locator(".rdp-month_caption").first()).toHaveText(wanted);
  return calendar.locator("tbody td:not([data-outside])").getByRole("button").filter({ hasText: new RegExp(`^${Number(iso.slice(8))}$`) });
}

async function ministry(page: Page, timeZone?: string) {
  await signIn(page, `zone-${randomUUID()}@example.invalid`);
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Zone Church", audience: "church", ...(timeZone ? { timeZone } : {}) } });
  return (await response.json()).tenantId as string;
}

for (const zone of ["Europe/Bucharest", "America/Los_Angeles"]) {
  test.describe(`in ${zone}`, () => {
    test.use({ timezoneId: zone });
    test("the ledger's period: number, label and saved day are the day clicked, over new year and the spring clock change", async ({ page }) => {
      test.setTimeout(300_000);
      const tenant = await ministry(page);
      await page.goto(`/workspaces/${tenant}/giving/ledger`);
      // 29 March 2026 is the day Romania moves its clocks forward.
      for (const iso of ["2026-12-31", "2027-01-01", "2026-03-29"]) {
        await page.locator("[data-ledger-filters]:visible").click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: "Clear", exact: true }).click();
        const day = await dayButton(dialog, iso);
        await expect(day).toHaveAccessibleName(new RegExp(inWords(iso, { weekday: "long", year: "numeric", month: "long", day: "numeric" })));
        await expect(day).toHaveAttribute("data-day", iso);
        await day.click();
        const asked = page.waitForRequest((request) => request.url().includes("/giving/ledger") && request.url().includes("from="));
        await dialog.getByRole("button", { name: "Show results" }).click();
        const sent = new URL((await asked).url()).searchParams;
        expect([sent.get("from"), sent.get("to")]).toEqual([iso, iso]);
        await expect(page.getByRole("button", { name: new RegExp(`${inWords(iso, { month: "short", day: "numeric", year: "numeric" })}`) }).first()).toBeVisible();
      }
    });
  });
}

for (const zone of ["Europe/Bucharest", "America/Los_Angeles"]) test.describe(`real paths in ${zone}`, () => {
  test.use({ timezoneId: zone });

  test("newsletter: the time picked for later is on the day clicked", async ({ page }) => {
    test.setTimeout(300_000);
    const tenant = await ministry(page, zone);
    await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
    // The first press can land before the page is live.
    await expect(async () => {
      await page.locator('section [data-template="weekly-update"]').getByRole("button", { name: "Use Weekly update" }).click({ timeout: 5_000 });
      await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/, { timeout: 10_000 });
    }).toPass({ timeout: 90_000 });
    const when = page.locator('[data-editor-row="when"]'), picker = page.locator('[data-schedule-picker="nl-at"]'), iso = later(6);
    // The row can be pressed before the page is live.
    await expect(async () => { await when.click({ timeout: 5_000 }); await expect(picker).toBeVisible({ timeout: 5_000 }); }).toPass({ timeout: 60_000 });
    await (await dayButton(picker, iso)).click();
    await picker.getByLabel("Time", { exact: true }).fill("09:00");
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(when).toContainText(new RegExp(`${inWords(iso, { month: "short" })}[a-z]* ${Number(iso.slice(8))}\\b`));
  });

  test("social: a post scheduled from the phone goes out on the day clicked", async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const tenant = await ministry(page, zone);
    releaseAfter(tenant);
    const linked = await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } });
    expect(linked.status()).toBe(201);
    await page.goto(`/workspaces/${tenant}/social/compose`);
    await page.getByLabel("Post text").fill("Synthetic post for a later day");
    await page.getByTestId("phone-author").click();
    const facebook = page.locator('[data-testid="phone-account-row"][data-platform="facebook"]');
    await expect(facebook).toBeVisible();
    if ((await facebook.getAttribute("aria-checked")) !== "true") await facebook.click();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByTestId("phone-composer").getByRole("button", { name: "Schedule", exact: true }).click();
    const sheet = page.getByTestId("phone-schedule-sheet");
    await sheet.getByRole("radio", { name: /Choose a date and time/ }).click();
    const iso = later(6);
    await sheet.locator("[data-date-field]").click();
    await (await dayButton(page.locator('[data-slot="popover-content"]'), iso)).click();
    await sheet.getByLabel("Time", { exact: true }).fill("12:00");
    const sent = page.waitForRequest((request) => (request.postData() ?? "").includes('"scheduledFor"'));
    await sheet.getByRole("button", { name: "Schedule", exact: true }).click();
    const instant = /"scheduledFor":"([^"]+)"/.exec((await sent).postData()!)![1]!;
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(instant))).toBe(iso);
  });
});

test.describe("the ministry's today", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  test("a new gift and a new project expense are dated by the ministry's time zone, not the device's or UTC's", async ({ page }) => {
    // Noon UTC: the same day in UTC and Los Angeles, already the next day in Kiritimati (UTC+14).
    await page.clock.setFixedTime(new Date("2026-12-31T12:00:00Z"));
    const tenant = await ministry(page, "Pacific/Kiritimati");
    const campaign = await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "idempotency-key": randomUUID() }, data: { name: "Synthetic outreach", type: "conference" } });
    const { id } = (await campaign.json()) as { id: string };
    await page.goto(`/workspaces/${tenant}/home`);
    const plus = page.locator("[data-sidebar-create]");
    await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await plus.click();
    await page.locator('[data-create-kind="gift"]').click();
    await expect(page.locator('[data-quick-create="gift"] [data-date-field]')).toHaveAttribute("data-date-field", "2027-01-01");
    // The money screen's day comes from the server, on its real clock.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Kiritimati" }).format(new Date());
    await page.goto(`/workspaces/${tenant}/giving/ledger/budget?project=${id}&record=expense`);
    await expect(page.getByRole("dialog").locator('input[type="date"]')).toHaveValue(today);
  });
});
