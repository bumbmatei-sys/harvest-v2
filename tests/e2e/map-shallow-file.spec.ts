import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { publishListedChurch } from "./helpers/listed-church";
import { expect as check, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// A street file that does not go deep. The live file ends at zoom 10 while two screens open at 16: everything there was bare ground.
// The small test extract stands in for it, with the depth its header states set lower (byte 101 of a PMTiles header).
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });

async function streetFile(page: Page, deepest: number) {
  const file = Buffer.from(readFileSync("tests/fixtures/map/city.pmtiles"));
  file[101] = deepest;
  await page.route("**/map-dev/city.pmtiles", (route) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
    if (!start) return route.fulfill({ status: 416 });
    const last = Math.min(Number(end), file.length - 1);
    return route.fulfill({ status: 206, body: file.subarray(Number(start), last + 1), contentType: "application/octet-stream",
      headers: { "content-range": `bytes ${start}-${last}/${file.length}`, "accept-ranges": "bytes" } });
  });
}

/** The share of the map that is not its single most common colour: nothing but ground is (near) zero. The pin and the controls are left out. */
async function drawn(page: Page, map: Locator) {
  const picture = await map.locator("canvas").first().screenshot({ style: "[data-center-pin], svg, p, button, .maplibregl-control-container { visibility: hidden !important; }" });
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height), context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data, counts = new Map<number, number>();
    for (let at = 0; at < pixels.length; at += 4) {
      const color = (pixels[at] << 16) | (pixels[at + 1] << 8) | pixels[at + 2];
      counts.set(color, (counts.get(color) ?? 0) + 1);
    }
    return 1 - Math.max(...counts.values()) / (pixels.length / 4);
  }, picture.toString("base64"));
}

test("the small map on a church page draws the streets of a file that ends at zoom 10", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const church = await publishListedChurch(page);
  await streetFile(page, 10);
  await page.goto(`/account/churches/${church}`);
  const map = page.locator("[data-church-map]");
  await expect(map.locator("[data-map-loaded]")).toBeVisible();
  await expect.poll(() => drawn(page, map)).toBeGreaterThan(0.1);
});

// At zoom 8 the file allows no closer than 11, under the 12 a pin otherwise asks for: saving must still work.
for (const deepest of [10, 8]) {
  test(`a pin is placed and saved with a file that ends at zoom ${deepest}`, async ({ page, context }) => {
    test.setTimeout(180_000);
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 35.899, longitude: 14.513 });
    await signIn(page);
    const church = await publishListedChurch(page);
    await streetFile(page, deepest);
    await page.goto(`/workspaces/${church}/crm/people?settings=ministry/locations`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await page.getByRole("button", { name: /^Main/ }).click();
    await page.getByRole("button", { name: /^Map pin/ }).click();
    const picker = page.locator("[data-pin-picker]");
    await expect(picker.locator("[data-map-loaded]")).toBeVisible();
    await expect.poll(() => drawn(page, picker)).toBeGreaterThan(0.1);
    const save = picker.getByRole("button", { name: "Save pin", exact: true });
    await expect(save).toBeEnabled();
    await picker.getByRole("button", { name: "Use my location" }).click();
    await expect(save).toBeEnabled();
    await expect.poll(() => drawn(page, picker)).toBeGreaterThan(0.1);
    await save.click();
    await expect(picker).toHaveCount(0);
  });
}
