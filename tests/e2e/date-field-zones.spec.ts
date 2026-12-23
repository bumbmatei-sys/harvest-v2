import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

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
