import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06 step 1: the owner places a location's pin. 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };

const picker = (page: Page) => page.locator("[data-pin-picker]");
const profile = async (page: Page, tenant: string) => (await page.request.get(`/api/workspaces/${tenant}/profile`)).json();
const pinOf = async (page: Page, tenant: string) => { const location = (await profile(page, tenant)).locations[0]; return [location.latitude, location.longitude]; };

async function church(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: false, locations: [
    { name: "Main hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" },
  ] } });
  expect(saved.ok()).toBe(true);
  return tenant;
}
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude(".maplibregl-canvas").analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/${name}-390-${scheme}.png`, animations: "disabled" }); }
}
async function openLocation(page: Page, tenant: string) {
  await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry/locations`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: /^Main hall/ }).click();
  await expect(page.getByRole("button", { name: /^Map pin/ })).toBeVisible();
}

for (const scheme of ["light", "dark"] as const) {
  test(`the owner places a pin by tap or typing, with no outside map service, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const outside: string[] = [];
    page.on("request", (request) => { const url = new URL(request.url()); if (url.protocol.startsWith("http") && url.origin !== new URL(origin).origin) outside.push(url.origin); });
    const tenant = await church(page);
    await openLocation(page, tenant);
    await page.getByRole("button", { name: /^Map pin/ }).click();
    await expect(picker(page).locator("[data-map-loaded]")).toBeVisible();
    await expect(picker(page).getByRole("button", { name: "Save pin" })).toBeDisabled();

    await picker(page).locator(".maplibregl-canvas").click();
    await expect(picker(page).getByLabel("Latitude")).toHaveValue(/^-?\d+\.\d{5}$/);
    await picker(page).getByLabel("Latitude").fill("45.5");
    await picker(page).getByLabel("Longitude").fill("500");
    await expect(picker(page).getByText("Enter both coordinates")).toBeVisible();
    await expect(picker(page).getByRole("button", { name: "Save pin" })).toBeDisabled();
    await picker(page).getByLabel("Longitude").fill("25.25");
    for (const button of [picker(page).getByRole("button", { name: "Zoom in" }), picker(page).getByRole("button", { name: "Save pin" }), picker(page).getByRole("button", { name: "Use my location" })]) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await audit(page, "map-pin-picker", scheme);
    await picker(page).getByRole("button", { name: "Save pin" }).click();
    await expect.poll(() => pinOf(page, tenant)).toEqual([45.5, 25.25]);
    await expect(page.getByRole("button", { name: /^Map pin/ })).toContainText("Placed");
    await audit(page, "map-pin-location", scheme);

    await page.getByRole("button", { name: /^Map pin/ }).click();
    await picker(page).getByRole("button", { name: "Remove pin" }).click();
    await expect.poll(() => pinOf(page, tenant)).toEqual([null, null]);
    expect(outside).toEqual([]);
  });
}

test("the device position is asked for only on tap, and a refusal leaves typing and the map usable", async ({ page }) => {
  const tenant = await church(page);
  await openLocation(page, tenant);
  await page.evaluate(() => {
    const state = window as unknown as { asked: number };
    state.asked = 0;
    navigator.geolocation.getCurrentPosition = (_ok, fail) => { state.asked += 1; fail?.({ code: 1, message: "denied" } as GeolocationPositionError); };
  });
  await page.getByRole("button", { name: /^Map pin/ }).click();
  await expect(picker(page).locator("[data-map-loaded]")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);
  await picker(page).getByRole("button", { name: "Use my location" }).click();
  await expect(picker(page).getByText("Your location is not available")).toBeVisible();
  await picker(page).getByLabel("Latitude").fill("10");
  await picker(page).getByLabel("Longitude").fill("20");
  await expect(picker(page).getByRole("button", { name: "Save pin" })).toBeEnabled();
});
