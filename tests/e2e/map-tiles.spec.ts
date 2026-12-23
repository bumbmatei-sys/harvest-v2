import { readFileSync } from "node:fs";
import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { serveMapTiles, type MapTileBucket } from "../../src/worker/map-tiles";

// The street map drawn from the answers of the Worker's own tile route. The dev server has no Worker, so the browser's reads of its tile
// file are handed to the route's handler, as the new address, with the small test extract standing in for the bucket.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };

const extract = readFileSync("tests/fixtures/map/city.pmtiles");
const stored = { size: extract.length, httpEtag: '"synthetic-city"' };
const bucket: MapTileBucket = {
  head: async () => stored,
  get: async (_, { range }) => ({ ...stored, body: new Response(new Uint8Array(extract.subarray(range.offset, range.offset + range.length))).body! }),
};

test("the pin map reads its streets through the tile route", async ({ page }) => {
  test.setTimeout(120_000);
  const answers: number[] = [];
  await page.route("**/map-dev/city.pmtiles", async (route) => {
    const request = route.request();
    const response = await serveMapTiles(new Request(`${origin}/map/tiles/streets-2026-12.pmtiles`, { headers: await request.allHeaders() }), bucket, { waitUntil() {} });
    answers.push(response.status);
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: false, locations: [
    { name: "Main hall", address1: "1 Example Road", city: "Valletta", country: "Malta", primary: true, visibility: "public" },
  ] } });
  expect(saved.ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry/locations`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: /^Main hall/ }).click();
  await page.getByRole("button", { name: /^Map pin/ }).click();
  const picker = page.locator("[data-pin-picker]");
  await expect(picker.locator("[data-map-loaded]")).toBeVisible();
  // The description, the directory and the tiles: several reads, every one a partial answer.
  await expect.poll(() => answers.length).toBeGreaterThan(1);
  expect(answers.filter((status) => status !== 206)).toEqual([]);
});
