import { expect, type Locator } from "@playwright/test";

/** Picks a day in the shared date field (components/date-field.tsx): opens its calendar, pages to the month and chooses the day. */
export async function pickDay(field: Locator, day: string) {
  const page = field.page(), calendar = page.locator('[data-slot="popover-content"] [data-slot="calendar"]');
  const from = (await field.getAttribute("data-date-field")) || new Date().toISOString().slice(0, 10);
  const month = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7));
  const steps = month(day) - month(from);
  await field.click();
  for (let step = 0; step < Math.abs(steps); step++) await calendar.getByRole("button", { name: steps > 0 ? /next month/i : /previous month/i }).click();
  // Neighbouring months' days are shown too: the chosen one is inside this month's cells.
  await calendar.locator('[role="gridcell"]:not([data-outside])').getByRole("button").filter({ hasText: new RegExp(`^${Number(day.slice(8))}$`) }).click();
  await expect(field).toHaveAttribute("data-date-field", day);
}
