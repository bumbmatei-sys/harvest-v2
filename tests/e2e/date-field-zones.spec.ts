import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { attached } from "./helpers/webkit";

// The one date field prints the day it holds, east and west of Greenwich (a local midnight printed in UTC is the day before).
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

for (const zone of ["Europe/Bucharest", "America/Los_Angeles"]) {
  test.describe(`in ${zone}`, () => {
    test.use({ timezoneId: zone });
    test("the date button reads the day it holds, before and after picking", async ({ page }) => {
      test.setTimeout(300_000);
      await signIn(page, `datezone-${randomUUID()}@example.invalid`);
      const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Date Church", audience: "church" } })).json()).tenantId as string;
      await page.goto(`/workspaces/${tenant}/events/new`);
      const row = page.locator("[data-event-builder] [data-event-row=when]");
      await expect.poll(() => row.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
      await row.click();
      const date = page.locator("[data-event-drawer=when]").getByRole("button", { name: "Starts", exact: true });
      const dayShown = async () => {
        const iso = (await date.getAttribute("data-date-field"))!;
        await expect(date).toContainText(new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${iso}T12:00:00Z`)));
        return iso;
      };
      const before = await dayShown();
      await date.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-slot="popover-content"] [data-slot="calendar"]')).toBeVisible();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      expect(await dayShown()).not.toBe(before);
    });
  });
}

test.describe("a new event", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  for (const [timeZone, named] of [["Europe/Bucharest", true], ["America/Los_Angeles", false]] as const) {
    test(`starts in the ministry's time zone (${timeZone}), named only to a reader elsewhere`, async ({ page }) => {
      test.setTimeout(300_000);
      await signIn(page, `datezone-${randomUUID()}@example.invalid`);
      const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Date Church", audience: "church", timeZone } })).json()).tenantId as string;
      await page.goto(`/workspaces/${tenant}/events/new`);
      const row = page.locator("[data-event-builder] [data-event-row=when]");
      await expect(row).toBeVisible();
      if (named) await expect(row).toContainText(timeZone); else await expect(row).not.toContainText(timeZone);
      await attached(page.locator("#event-title"));
      await page.locator("#event-title").fill("Prayer evening");
      await expect(page).toHaveURL(/\/events\/[0-9a-f-]+\/edit$/);
      const id = page.url().split("/").at(-2)!;
      expect(await (await page.request.get(`/api/workspaces/${tenant}/events/${id}`)).json()).toMatchObject({ timeZone });
      // The short form offers the same clock: at 12:30 UTC the next whole hour in that zone.
      await page.clock.setFixedTime(new Date("2027-01-15T12:30:00Z"));
      await page.goto(`/workspaces/${tenant}/home`);
      const plus = page.locator("[data-phone-create]");
      await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
      await plus.click();
      await page.locator('[data-create-kind="event"]').click();
      await expect(page.locator('[data-quick-create="event"]').getByLabel("Starts")).toHaveValue(named ? "15:00" : "05:00");
    });
  }
});
