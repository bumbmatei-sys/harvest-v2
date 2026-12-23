import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";

// Review pictures of Churches on a wide screen (list and map, then one church open), only with HARVEST_E2E_SHOTS=1. The map file is the committed
// test extract: real OpenStreetMap streets of central Valletta, so the churches here stand inside it and the map is zoomed to fill the frame.
// Synthetic churches; pictures go to U06_SHOTS (default audit-shots/), never committed. Run it alone: other specs' churches would join the list.
test.skip(!process.env.HARVEST_E2E_SHOTS, "pictures only");
const dir = process.env.U06_SHOTS ?? "audit-shots", headers = { origin };
const extract = readFileSync("tests/fixtures/map/city.pmtiles");

test("pictures: Churches at 1440 with the street map", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const admin = await discoverAdmin();
  const ids: string[] = [];
  try {
    for (const [name, latitude, longitude] of [["Harbour Church", 35.8985, 14.5120], ["Hilltop Fellowship", 35.8915, 14.5010], ["Northern Chapel", 35.9045, 14.4985]] as const) {
      const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
      const owner = await context.newPage();
      await signIn(owner, `u06p-${randomUUID()}@example.invalid`);
      expect((await owner.request.put("/api/account/profile", { headers, data: { name: "Ruth Lane", locale: null, cityRegion: null } })).ok()).toBe(true);
      const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
      const profile = await owner.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" }, tradition: { value: "Baptist", visibility: "public" }, languages: { value: ["en"], visibility: "public" }, accessibility: { value: ["step_free"], visibility: "public" } },
        locations: [{ name: "Main", address1: "1 Example Road", city: "Valletta", region: null, country: "MT", serviceTimes: ["Sunday 10:00"], services: [], primary: true, visibility: "public", latitude, longitude }] } });
      expect(profile.ok(), await profile.text()).toBe(true);
      expect((await owner.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      ids.push(tenant);
      await context.close();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/map-dev/city.pmtiles", (route) => {
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
      if (!start) return route.fulfill({ status: 416 });
      const last = Math.min(Number(end), extract.length - 1);
      return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream", headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
    });
    await signIn(page, `u06p-${randomUUID()}@example.invalid`);
    await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 35.898, longitude: 14.505 } } as GeolocationPosition); });
    for (const mode of ["light", "dark"] as const) {
      // The page takes the system's colours as it loads.
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.goto("/account/churches");
      const list = page.locator("[data-church-list]"), map = page.locator("[data-church-map-all]");
      await expect(map.locator("[data-map-loaded]")).toBeVisible();
      await list.getByRole("button", { name: "Use my location" }).click();
      await expect(list.locator("[data-church-distance]")).toHaveCount(3);
      for (let step = 0; step < 2; step += 1) { await page.waitForTimeout(700); await map.getByRole("button", { name: "Zoom in" }).click(); }
      await expect(map.locator("[data-church-pin]")).toHaveCount(3);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${dir}/u06-churches-1440-${mode}.png` });
      await page.goto(`/account/churches/${ids[0]}`);
      await expect(page.locator("[data-church-page]").getByRole("heading", { name: "Harbour Church" })).toBeVisible();
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${dir}/u06-church-open-1440-${mode}.png` });
    }
  } finally { await admin.end(); }
});
