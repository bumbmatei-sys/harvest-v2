import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { pickDay } from "./helpers/date-field";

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

// A calendar day has no time zone: what is chosen is what is shown, saved and shown again, east and west of Greenwich.
// Today's own date runs in every zone; the last day of February is always covered too, because the next day is then in another month.
const monthEnd = "2027-02-28T20:00:00Z";
for (const [zone, now] of [["Europe/Bucharest"], ["America/Los_Angeles"], ["Pacific/Auckland"], ["America/Los_Angeles", monthEnd]] as [zone: string, now?: string][]) {
  test.describe(now ? `in ${zone}, at ${now}` : `in ${zone}`, () => {
    test.use({ timezoneId: zone, viewport: { width: 1440, height: 900 } });
    test("a day reads the same everywhere it is shown", async ({ page }) => {
      if (now) await page.clock.setFixedTime(new Date(now));
      await signIn(page, `zone-${randomUUID()}@example.invalid`);
      const post = async (path: string, data: unknown) => (await page.request.post(path, { headers: { origin, "idempotency-key": randomUUID() }, data })).json();
      const tenant = (await post("/api/workspaces", { name: "Synthetic Date Church", audience: "church" })).tenantId as string;
      const fund = await post(`/api/workspaces/${tenant}/fundraising`, { title: "General giving", goalCents: "500000", currency: "EUR" });
      await post(`/api/workspaces/${tenant}/fundraising/${fund.id}/gifts`, { amountCents: "2500", giftDate: "2026-11-21", confirmed: true });
      await page.goto(`/workspaces/${tenant}/home`);
      const plus = page.locator("[data-sidebar-create]");
      await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
      await plus.click();
      await page.locator('[data-create-kind="event"]').click();
      const form = page.locator('[data-quick-create="event"]');
      const date = form.getByRole("button", { name: "Date", exact: true });
      const before = (await date.getAttribute("data-date-field"))!;
      const next = new Date(`${before}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      const chosen = next.toISOString().slice(0, 10), words = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(next);
      const calendar = page.locator('[data-slot="popover-content"]');
      // The number on a day is the day it chooses. The helper pages on first when the next day is in another month.
      await pickDay(date, chosen);
      await expect(date).toHaveAttribute("data-date-field", chosen);
      await expect(date).toHaveText(words);
      await date.click();
      await expect(calendar.locator('[data-selected-single="true"]')).toHaveText(String(next.getUTCDate()));
      await expect(calendar.locator(".rdp-month_caption")).toHaveText(new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(next));
      await page.keyboard.press("Escape");
      await form.getByLabel("Name").fill("Synthetic picnic");
      const saved = page.waitForRequest((request) => request.method() === "PUT" && /\/events\/[0-9a-f-]{36}$/.test(request.url()));
      await form.getByRole("button", { name: "Save draft", exact: true }).click();
      // An event is on the ministry's own clock, wherever the reader is: at the same moment it can be another day where they are.
      const body = (await saved).postDataJSON() as { startsAt: string; timeZone: string };
      expect(new Intl.DateTimeFormat("en-CA", { timeZone: body.timeZone }).format(new Date(body.startsAt))).toBe(chosen);
      // A stored day in a money list.
      await page.goto(`/workspaces/${tenant}/giving/gifts`);
      await expect(page.locator("main")).toContainText("November 21");
    });
  });
}

// Just before and just after midnight, on the night the clocks move: the day chosen is the day saved and the day read back.
for (const [zone, dst, instants] of [
  ["Europe/Bucharest", "2027-03-28", ["2027-03-27T21:50:00Z", "2027-03-27T22:10:00Z"]],
  ["America/Los_Angeles", "2027-03-14", ["2027-03-14T07:50:00Z", "2027-03-14T08:10:00Z"]],
] as const) {
  test.describe(`around midnight in ${zone}`, () => {
    test.use({ timezoneId: zone, viewport: { width: 1440, height: 900 } });
    for (const instant of instants) {
      test(`a clock-change day survives saving and reopening, at ${instant}`, async ({ page }) => {
        await page.clock.setFixedTime(new Date(instant));
        await signIn(page, `midnight-${randomUUID()}@example.invalid`);
        const created = await page.request.post("/api/workspaces", { headers: { origin, "idempotency-key": randomUUID() }, data: { name: "Synthetic Night Church", audience: "church" } });
        const tenant = (await created.json()).tenantId as string;
        await page.goto(`/workspaces/${tenant}/home`);
        const plus = page.locator("[data-sidebar-create]");
        await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
        await plus.click();
        await page.locator('[data-create-kind="event"]').click();
        const form = page.locator('[data-quick-create="event"]');
        await pickDay(form.getByRole("button", { name: "Date", exact: true }), dst);
        await expect(form.getByRole("button", { name: "Date", exact: true })).toHaveAttribute("data-date-field", dst);
        await form.getByLabel("Name").fill("Synthetic night watch");
        await form.getByLabel("Starts").fill("10:00");
        await form.getByLabel("Ends").fill("11:00");
        const saved = page.waitForResponse((response) => response.request().method() === "PUT" && /\/events\/[0-9a-f-]{36}$/.test(response.url()));
        await form.getByRole("button", { name: "Save draft", exact: true }).click();
        const response = await saved, body = response.request().postDataJSON() as { startsAt: string };
        expect(response.ok()).toBe(true);
        expect(new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(body.startsAt))).toBe(dst);
        // The short form closes itself and goes back to Home; WebKit refuses a new address while that is still under way, so ask again.
        await expect(form).toHaveCount(0);
        await expect(async () => { await page.goto(`/workspaces/${tenant}/events/${response.url().split("/").pop()}`); }).toPass({ timeout: 30_000 });
        await expect(page.locator("main")).toContainText("Synthetic night watch");
        const words = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(new Date(`${dst}T12:00:00Z`));
        await expect(page.locator("main")).toContainText(words);
      });
    }
  });
}
