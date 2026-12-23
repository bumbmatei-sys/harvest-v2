import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A moment that happened reads on the reader's own clock, including just after their midnight, with no hydration complaint.
for (const timezoneId of ["Europe/Bucharest", "America/Los_Angeles"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });
    test("the documents list shows when a document changed on the reader's clock", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error" && /hydrat/i.test(message.text())) errors.push(message.text()); });
      await signIn(page);
      const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
      await page.goto(`/workspaces/${tenant}/docs`);
      await page.getByRole("button", { name: "New doc" }).filter({ visible: true }).first().click();
      await expect(page).toHaveURL(/\/docs\/[0-9a-f-]{36}/, { timeout: 30_000 });
      await page.goto(`/workspaces/${tenant}/docs`);
      const stamp = page.locator("time[datetime]").filter({ visible: true }).first();
      const iso = (await stamp.getAttribute("datetime"))!;
      const own = await page.evaluate((value) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(value)), iso);
      await expect(stamp).toContainText(own);
      await page.reload();
      await expect(stamp).toContainText(own);
      expect(errors).toEqual([]);
    });
  });
}
