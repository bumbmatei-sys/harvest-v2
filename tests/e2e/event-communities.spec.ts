import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The event editor's "Show in communities": choose, take out, and make a new community there. A series changes on every date.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("an event is shown in communities from its editor, on every date of a series", async ({ page }) => {
  test.setTimeout(300_000);
  mkdirSync("audit-shots", { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name: "Sunday Crew", slug: `crew-${randomUUID().slice(0, 8)}` } })).ok()).toBe(true);
  const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 7 * 86_400_000;
  expect((await page.request.put(url, { headers, data: { version: 0, title: "Youth night", description: "", timeZone: "Europe/Bucharest",
    capacity: null, reminderMinutes: null, joinUrl: null, startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.post(`${url}/series`, { headers, data: { frequency: "weekly", until: new Date(start + 15 * 86_400_000).toISOString().slice(0, 10), version: 1 } })).ok()).toBe(true);

  await page.goto(`/workspaces/${tenant}/events/${id}`);
  const row = page.locator("[data-event-row=communities]"), drawer = page.locator("[data-event-drawer=communities]");
  await expect(row).toContainText("Not in a community");
  await expect(async () => { await row.click({ timeout: 2_000 }); await expect(drawer).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  const crew = drawer.getByRole("checkbox", { name: "Sunday Crew" });
  await crew.click();
  await expect(crew).toBeChecked();
  await drawer.getByRole("button", { name: "New community" }).click();
  const naming = page.getByRole("dialog", { name: "New community" });
  await naming.getByRole("textbox", { name: "Community name" }).fill("Young adults");
  await naming.getByRole("button", { name: "Create community" }).click();
  await expect(drawer.getByRole("checkbox", { name: "Young adults" })).toBeChecked();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
    await page.screenshot({ path: `audit-shots/event-communities-${width}.png` });
  }
  await crew.click();
  await expect(crew).not.toBeChecked();
  await drawer.getByRole("button", { name: "Done" }).click();
  await expect(row).toContainText("Young adults");

  // Every date of the series carries the same placement.
  const series = await (await page.request.get(`${url}/series`)).json() as { series: { dates: { id: string }[] } };
  expect(series.series.dates.length).toBeGreaterThan(1);
  for (const date of series.series.dates) {
    await page.goto(`/workspaces/${tenant}/events/${date.id}/edit`);
    await expect(page.locator("[data-event-row=communities]")).toContainText("Young adults");
    await expect(page.locator("[data-event-row=communities]")).not.toContainText("Sunday Crew");
  }
});
