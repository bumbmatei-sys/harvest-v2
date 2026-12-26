import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A search that finds nothing says so and offers to clear it, instead of "no drafts" or an empty area.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const [width, height] of [[390, 844], [1280, 900]] as const) {
  test(`Events under Past and CRM reports say "no match" for a search, and Clear search brings them back (${width})`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await signIn(page, `no-match-${width}-${randomUUID()}@example.invalid`);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Search Church", audience: "church" } })).json()).tenantId as string;
    const main = page.locator("main");
    await page.goto(`/workspaces/${tenant}/events?filter=past`);
    const search = main.getByRole("searchbox").filter({ visible: true });
    await search.fill("zzz");
    await expect(main.getByText("No events match your search").filter({ visible: true })).toBeVisible();
    await main.getByRole("button", { name: "Clear search", exact: true }).filter({ visible: true }).last().click();
    await expect(search).toHaveValue("");
    await expect(main.getByText("No events match your search").filter({ visible: true })).toHaveCount(0);

    // The unified phone has its own report list, which already says it; this is the wider screen's.
    if (width < 1024) return;
    expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Synthetic contact" } })).ok()).toBe(true);
    await page.goto(`/workspaces/${tenant}/crm/reports`);
    const reports = main.getByTestId("reports-page");
    await reports.getByRole("searchbox").fill("zzz");
    await expect(reports.getByRole("heading", { name: "No matching reports" })).toBeVisible();
    await reports.getByRole("button", { name: "Clear search", exact: true }).last().click();
    await expect(reports.getByRole("heading", { name: "No matching reports" })).toHaveCount(0);
  });
}
