import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { expect, test } from "./helpers/test";

test.use({ reducedMotion: "reduce" });

test("past events in the month view meet AA contrast on desktop and phone", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, `event-contrast-${randomUUID()}@example.invalid`);
  const workspace = await page.request.post("/api/workspaces", {
    headers: { origin }, data: { name: "Event contrast fixture", audience: "church" },
  });
  expect(workspace.status()).toBe(201);
  const { tenantId } = await workspace.json() as { tenantId: string };
  const eventId = randomUUID(), title = "Past gathering";
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 10));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 11));
  const day = start.toISOString().slice(0, 10), month = day.slice(0, 7);

  // The publish action requires a future end time. Seed one historical event in the disposable database.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query(`insert into events (tenant_id, id, title, time_zone, starts_at, ends_at, status, published_at)
      values ($1, $2, $3, 'UTC', $4, $5, 'published', $4)`, [tenantId, eventId, title, start, end]);
  } finally {
    await admin.end();
  }

  const base = `/workspaces/${tenantId}/events`;
  const monthView = `${base}?view=calendar&month=${month}`;
  const cell = `[data-slot="month-view"] [data-day="${day}"]`;
  const chip = `${cell} [data-past-event="true"]`;
  const card = `a[href="${base}/${eventId}"]`;
  await page.goto(monthView);
  for (const theme of ["original", "terracotta", "darkmatter"] as const) {
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate(([brand, scheme]) => {
        localStorage.setItem("harvest-brand-theme", brand);
        localStorage.setItem("harvest-color-mode", scheme);
      }, [theme, mode]);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(width === 1280 ? monthView : `${monthView}&date=${day}`);
        await expect(page.locator("html")).toHaveAttribute("data-brand-theme", theme);
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        if (width === 1280) {
          await expect(page.locator(chip)).toContainText(title);
        } else {
          // Phone renders the shared week strip instead of the desktop month grid.
          await expect(page.locator(`[data-calendar-week] [data-day="${day}"]`)).toHaveAttribute("aria-pressed", "true");
          await expect(page.locator(card)).toContainText(title);
        }
        const target = width === 1280 ? chip : card;
        await expect(page.locator(target)).toBeVisible();
        await page.locator(target).scrollIntoViewIfNeeded();
        await settleForAxe(page);
        const label = `${theme} ${mode} ${width}px`;
        const result = await new AxeBuilder({ page }).include(target).withRules(["color-contrast"]).analyze();
        expect(result.violations, label).toEqual([]);
        expect(result.incomplete, label).toEqual([]);
        const ratios = result.passes.flatMap(rule => rule.nodes.flatMap(node =>
          node.any.map(check => check.data?.contrastRatio).filter((ratio): ratio is number => typeof ratio === "number")));
        expect(ratios.length, label).toBeGreaterThanOrEqual(2);
        expect(Math.min(...ratios), label).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});
