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
    if (width < 1024) expect(Math.round(Math.min(day.width, day.height))).toBeGreaterThanOrEqual(44);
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
