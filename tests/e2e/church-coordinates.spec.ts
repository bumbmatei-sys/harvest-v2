import { mkdirSync, readFileSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06 step 1: the owner places a location's pin. 390 px screenshots go to audit-shots/
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

const picker = (page: Page) => page.locator("[data-pin-picker]");

// The street map's one file, answered by byte range from the small test extract (one city; nothing outside this origin).
const extract = readFileSync("tests/fixtures/map/city.pmtiles");
async function serveTiles(page: Page) {
  const ranges: string[] = [];
  await page.route("**/map-dev/city.pmtiles", (route) => {
    const range = route.request().headers()["range"] ?? "";
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range) ?? [];
    if (!start) return route.fulfill({ status: 416 });
    ranges.push(range);
    const last = Math.min(Number(end), extract.length - 1);
    return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream",
      headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
  });
  return ranges;
}
const profile = async (page: Page, tenant: string) => (await page.request.get(`/api/workspaces/${tenant}/profile`)).json();
const pinOf = async (page: Page, tenant: string) => { const location = (await profile(page, tenant)).locations[0]; return [location.latitude, location.longitude]; };

async function church(page: Page) {
  await serveTiles(page);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: false, locations: [
    { name: "Main hall", address1: "1 Example Road", city: "Valletta", country: "Malta", primary: true, visibility: "public" },
  ] } });
  expect(saved.ok()).toBe(true);
  return tenant;
}
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude(".maplibregl-canvas").analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/${name}-390-${scheme}.png`, animations: "disabled" }); }
}
async function openLocation(page: Page, tenant: string) {
  await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry/locations`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: /^Main hall/ }).click();
  await expect(page.getByRole("button", { name: /^Map pin/ })).toBeVisible();
}

const save = (page: Page) => picker(page).getByRole("button", { name: "Save pin" });
/** The middle of the map, where the fixed pin points. */
async function tapBeside(page: Page, dx: number, dy: number) {
  const box = (await picker(page).locator(".maplibregl-canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
}

for (const scheme of ["light", "dark"] as const) {
  test(`the owner places a pin on the street map with no coordinates and no outside service, ${scheme}`, async ({ page }) => {
    // On a fresh dev server the first run compiles sign-in (about 6 s) and the Settings page (about 8 s) before anything is checked.
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    const outside: string[] = [];
    page.on("request", (request) => { const url = new URL(request.url()); if (url.protocol.startsWith("http") && url.origin !== new URL(origin).origin) outside.push(url.origin); });
    const tenant = await church(page);
    const fonts: number[] = [], tiles: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/map/fonts/")) fonts.push(response.status());
      if (response.url().endsWith("/map-dev/city.pmtiles")) tiles.push(response.request().headers()["range"] ?? "");
    });
    await openLocation(page, tenant);
    await page.getByRole("button", { name: /^Map pin/ }).click();
    await expect(picker(page).locator("[data-map-loaded]")).toBeVisible();
    // Opened on the town of the saved address, which is written on top; nothing is saved until the person places the pin.
    await expect(picker(page).locator("[data-pin-address]")).toHaveText("1 Example Road, Valletta, Malta");
    await expect(picker(page).locator("[data-center-pin]")).toBeVisible();
    await expect(save(page)).toBeDisabled();
    await expect(picker(page).locator("input")).toHaveCount(0);
    // A street map read by byte range from our own file, credited in words with no logo or library badge; the credit folds into (i).
    const attribution = picker(page).locator(".maplibregl-ctrl-attrib");
    await expect(attribution.getByRole("link", { name: "© OpenStreetMap contributors" })).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    await expect(attribution).not.toContainText(/MapLibre|Protomaps/);
    await expect(picker(page).locator(".maplibregl-ctrl-logo")).toHaveCount(0);
    await expect(attribution).toHaveClass(/maplibregl-compact-show/);
    await expect(attribution).not.toHaveClass(/maplibregl-compact-show/, { timeout: 15_000 });
    await expect(picker(page).locator(".maplibregl-ctrl-attrib-button")).toBeVisible();
    expect(tiles.length).toBeGreaterThan(0);

    await tapBeside(page, 60, 40);
    await expect(save(page)).toBeEnabled();
    for (const button of [picker(page).getByRole("button", { name: "Zoom in" }), save(page), picker(page).getByRole("button", { name: "Use my location" })])
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(picker(page).getByRole("heading", { name: "Main hall" })).toBeVisible();
    await expect(picker(page).getByRole("button", { name: "Back" })).toBeVisible();
    const credit = await attribution.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(credit === "rgb(255, 255, 255)").toBe(scheme === "light");
    await audit(page, "map-pin-picker", scheme);
    // The same screen as a window on a wide display.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(save(page)).toBeEnabled();
    await page.screenshot({ path: `${shots}/map-pin-picker-1440-${scheme}.png`, animations: "disabled" });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(fonts.filter((status) => status !== 200)).toEqual([]);
    // The tapped spot (south-east of the town's middle) is what gets saved, even when Save follows at once.
    await tapBeside(page, 40, 20);
    await save(page).click();
    await expect.poll(async () => (await pinOf(page, tenant))[0]).not.toBeNull();
    const [latitude, longitude] = await pinOf(page, tenant);
    expect(latitude).toBeCloseTo(35.9, 1);
    expect(longitude).toBeGreaterThan(14.5);
    await expect(page.getByRole("button", { name: /^Map pin/ })).toContainText("Placed");
    await audit(page, "map-pin-location", scheme);

    // A new address hides the pin until the owner saves it again.
    await page.getByLabel("City").fill("Elsewhere");
    await page.getByLabel("Street address").click();
    await expect(page.getByRole("button", { name: /^Map pin/ })).toContainText("Check your map pin");
    await expect.poll(async () => (await profile(page, tenant)).locations[0].pinCheck).toBe(true);
    await page.getByRole("button", { name: /^Map pin/ }).click();
    await save(page).click();
    await expect.poll(async () => (await profile(page, tenant)).locations[0].pinCheck).toBe(false);
    await expect(page.getByRole("button", { name: /^Map pin/ })).toContainText("Placed");

    await page.getByRole("button", { name: /^Map pin/ }).click();
    await picker(page).getByRole("button", { name: "Remove pin" }).click();
    await expect.poll(() => pinOf(page, tenant)).toEqual([null, null]);
    expect(outside).toEqual([]);
  });
}

test("a tile file that cannot be read shows no empty map to place a pin on", async ({ page }) => {
  test.setTimeout(90_000);
  const tenant = await church(page);
  await page.route("**/map-dev/city.pmtiles", (route) => route.fulfill({ status: 404 }));
  await openLocation(page, tenant);
  await page.evaluate(() => { navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 35.89, longitude: 14.5 } } as GeolocationPosition); });
  await page.getByRole("button", { name: /^Map pin/ }).click();
  await expect(picker(page).getByText("The map is not available")).toBeVisible();
  await expect(picker(page).locator(".maplibregl-canvas")).toHaveCount(0);
  await expect(picker(page).locator("[data-center-pin]")).toHaveCount(0);
  await expect(save(page)).toBeDisabled();
  // The device's own position is not a guess: it can still be saved.
  await picker(page).getByRole("button", { name: "Use my location" }).click();
  await save(page).click();
  await expect.poll(() => pinOf(page, tenant)).toEqual([35.89, 14.5]);
});

test("the device position is asked for only on tap: a refusal leaves the map usable, a position can be saved", async ({ page }) => {
  test.setTimeout(90_000);
  const tenant = await church(page);
  await openLocation(page, tenant);
  await page.evaluate(() => {
    const state = window as unknown as { asked: number };
    state.asked = 0;
    navigator.geolocation.getCurrentPosition = (ok, fail) => {
      state.asked += 1;
      if (state.asked === 1) fail?.({ code: 1, message: "denied" } as GeolocationPositionError);
      else ok({ coords: { latitude: 35.89, longitude: 14.5 } } as GeolocationPosition);
    };
  });
  await page.getByRole("button", { name: /^Map pin/ }).click();
  await expect(picker(page).locator("[data-map-loaded]")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);
  await picker(page).getByRole("button", { name: "Use my location" }).click();
  await expect(picker(page).getByText("Your location is not available")).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await picker(page).getByRole("button", { name: "Use my location" }).click();
  await expect(save(page)).toBeEnabled();
  await page.waitForTimeout(400);
  await save(page).click();
  await expect.poll(() => pinOf(page, tenant)).toEqual([35.89, 14.5]);
});
