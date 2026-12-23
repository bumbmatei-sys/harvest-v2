import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The one date field in a quick-create drawer: the calendar opens inside it, works by keyboard, and the chosen day is what is saved.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";

for (const [width, height, scheme] of [[390, 844, "light"], [390, 844, "dark"], [1440, 900, "light"], [1440, 900, "dark"]] as const) {
  test(`a quick-create date is picked from the shared calendar (${width}, ${scheme})`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await page.addInitScript((mode) => localStorage.setItem("harvest-color-mode", mode), scheme);
    await signIn(page, `date-${width}-${randomUUID()}@example.invalid`);
    const headers = { origin };
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Date Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/home`);
    const plus = page.locator(width < 1024 ? "[data-phone-create]" : "[data-sidebar-create]");
    await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await plus.click();
    await page.locator('[data-create-kind="event"]').click();
    const form = page.locator('[data-quick-create="event"]');
    const date = form.getByRole("button", { name: "Date", exact: true });
    await expect(date).toBeVisible();
    const before = (await date.getAttribute("data-date-field"))!;
    await date.focus();
    await page.keyboard.press("Enter");
    const calendar = page.locator('[data-slot="popover-content"] [data-slot="calendar"]');
    await expect(calendar).toBeVisible();
    // Whole and inside the screen, with a finger-sized day on a phone.
    await expect.poll(async () => { const box = (await calendar.boundingBox())!; return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height; }).toBe(true);
    const day = (await calendar.getByRole("gridcell").first().boundingBox())!;
    // The browser is en-US here, where the week starts on Sunday.
    await expect(calendar.locator("thead th").first()).toHaveText("Sun");
    if (width < 1024) expect(Math.round(day.height)).toBeGreaterThanOrEqual(44);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include('[data-slot="popover-content"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.screenshot({ path: `${shots}/date-field-${width}-${scheme}.png`, animations: "disabled" });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(calendar).toHaveCount(0);
    await expect(form).toBeVisible();
    const expected = new Date(`${before}T12:00:00Z`);
    expected.setUTCDate(expected.getUTCDate() + 1);
    const chosen = expected.toISOString().slice(0, 10);
    await expect(date).toHaveAttribute("data-date-field", chosen);
    await page.screenshot({ path: `${shots}/date-field-form-${width}-${scheme}.png`, animations: "disabled" });
    await form.getByLabel("Name").fill("Synthetic picnic");
    const saved = page.waitForRequest((request) => request.method() === "PUT" && /\/events\/[0-9a-f-]{36}$/.test(request.url()));
    await form.getByRole("button", { name: "Save draft", exact: true }).click();
    const body = (await saved).postDataJSON() as { startsAt: string };
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone) }).format(new Date(body.startsAt))).toBe(chosen);
  });
}

test.describe("in a British browser", () => {
  test.use({ locale: "en-GB", viewport: { width: 390, height: 844 } });
  test("the week starts on Monday", async ({ page }) => {
    await signIn(page, `date-gb-${randomUUID()}@example.invalid`);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Date Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/home`);
    const plus = page.locator("[data-phone-create]");
    await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await plus.click();
    await page.locator('[data-create-kind="event"]').click();
    await page.locator('[data-quick-create="event"]').getByRole("button", { name: "Date", exact: true }).click();
    await expect(page.locator("[data-slot=\"popover-content\"] thead th").first()).toHaveText("Mon");
  });
});

// Every width and both kinds of field (full and half width): all seven days are inside the calendar, and the calendar is on the screen.
for (const [width, height] of [[390, 844], [320, 640], [1440, 900]] as const) {
  for (const [kind, label] of [["event", "Date"], ["reminder", "Date"], ["gift", "Received"]] as const) {
    test(`the whole week fits: ${kind} at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await signIn(page, `week-${kind}-${width}-${randomUUID()}@example.invalid`);
      const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Date Church", audience: "church" } })).json()).tenantId as string;
      await page.goto(`/workspaces/${tenant}/home`);
      const plus = page.locator(width < 1024 ? "[data-phone-create]" : "[data-sidebar-create]");
      await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
      await plus.click();
      await page.locator(`[data-create-kind="${kind}"]`).click();
      await page.locator(`[data-quick-create="${kind}"]`).getByRole("button", { name: label, exact: true }).click();
      const popover = page.locator('[data-slot="popover-content"]');
      await expect(popover.locator("thead th")).toHaveCount(7);
      // Waits out the opening animation.
      await expect.poll(() => popover.evaluate((node) => {
        const box = node.getBoundingClientRect(), inside = (part: Element) => { const r = part.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5; };
        const cells = [...node.querySelectorAll("thead th, tbody td")];
        const month = node.querySelector(".rdp-month_caption")!.getBoundingClientRect();
        return { screen: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, days: cells.every(inside), sideways: node.scrollWidth <= node.clientWidth,
          month: month.top >= box.top - 0.5 && month.bottom <= box.bottom + 0.5 };
      })).toEqual({ screen: true, days: true, sideways: true, month: true });
      // With room on one side, the whole month shows at once; on a short screen at least three weeks do.
      await expect.poll(() => popover.locator("table").evaluate((table, tall) => {
        const shownRows = [...table.querySelectorAll("tbody tr")].filter((row) => row.getBoundingClientRect().bottom <= table.getBoundingClientRect().bottom + 0.5).length;
        return tall ? table.scrollHeight <= table.clientHeight + 1 : shownRows >= 3;
      }, height > 700)).toBe(true);
      // The last week is reachable, and the month stays in view while it is.
      const last = popover.locator("tbody tr").last().getByRole("button").last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await expect(popover.locator(".rdp-month_caption")).toBeInViewport();
      await page.screenshot({ path: `${shots}/week-${kind}-${width}.png`, animations: "disabled" });
    });
  }
}
