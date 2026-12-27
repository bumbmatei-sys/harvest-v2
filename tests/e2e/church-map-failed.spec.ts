import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";

// The street map's one file, as in the other map specs. Without it the screen takes the map away again as soon as the first tile is asked for.
const extract = readFileSync("tests/fixtures/map/city.pmtiles");

test("a map that cannot be downloaded leaves the Churches screen in place and can be tried again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // There is a map only when a church is listed, so this test lists one of its own.
  const headers = { origin }, name = `Mapped Church ${randomUUID().slice(0, 6)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
  const profile = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Main", address1: "1 Example Road", city: "Orlando", region: "Florida", country: "GB", serviceTimes: ["Sunday 10:00"], services: [], primary: true, visibility: "public", latitude: 35.8995, longitude: 14.5128 }] } });
  expect(profile.ok(), await profile.text()).toBe(true);
  expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
  const admin = await discoverAdmin();
  try { await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]); } finally { await admin.end(); }
  await page.route("**/map-dev/city.pmtiles", (route) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
    if (!start) return route.fulfill({ status: 416 });
    const last = Math.min(Number(end), extract.length - 1);
    return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream",
      headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
  });
  let fail = true;
  // Only the map's own parts: a file whose address or own code names the pins' layer.
  await page.route("**/_next/static/**/*.js*", async (route) => {
    const response = await route.fetch();
    if (fail && (/maplibre/.test(route.request().url()) || (await response.text()).includes("data-church-cluster"))) return route.abort();
    await route.fulfill({ response });
  });
  await page.goto("/account/churches");
  const failed = page.locator("[data-map-failed]");
  await expect(failed).toContainText("Couldn't load the map");
  await expect(page.locator("[data-church-list]").getByRole("searchbox")).toBeVisible();
  fail = false;
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(failed).toHaveCount(0);
  // Loaded, so it stays: a canvas alone is also there for a moment on a map that is about to be taken away.
  await expect(page.locator("[data-church-map-all] [data-map-loaded] canvas").first()).toBeAttached({ timeout: 30_000 });
});
