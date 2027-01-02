import { readFileSync } from "node:fs";
import { discoverAdmin } from "./helpers/discover";
import { publishListedChurch } from "./helpers/listed-church";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// The street map's one file, as in the other map specs. Without it the screen takes the map away again as soon as the first tile is asked for.
const extract = readFileSync("tests/fixtures/map/city.pmtiles");

test("an empty Churches directory still shows the map with a small status note and reachable list", async ({ page }) => {
  test.setTimeout(120_000);
  // Run before publishing a listed church in the test below, and restore any entries from earlier specs in the same shard so the empty state is isolated.
  const admin = await discoverAdmin();
  const saved = await admin.q<{ tenant_id: string; verified_at: string }>("select tenant_id, verified_at from church_directory_entries where verified_at is not null");
  try {
    if (saved.length) {
      await admin.q("update church_directory_entries set verified_at = null where verified_at is not null");
    }
    await signIn(page);
    await page.route("**/map-dev/city.pmtiles", (route) => {
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
      if (!start) return route.fulfill({ status: 416 });
      const last = Math.min(Number(end), extract.length - 1);
      return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream",
        headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
    });
    // Desktop: map + empty state note + side list panel both visible.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/account/churches");
    const map = page.locator("[data-church-map-all]");
    await expect(map).toBeVisible();
    await expect(map.locator("[data-church-none]")).toContainText("No churches listed yet");
    await expect(page.locator("[data-church-list]")).toBeVisible();
    // Phone: map + empty state note + reachable List button.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(map).toBeVisible();
    await expect(map.locator("[data-church-none]")).toContainText("No churches listed yet");
    await expect(map.getByRole("button", { name: "List" })).toBeVisible();
    // The words stand on one line on a solid pill (review of #1303).
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await map.locator("[data-church-none]").evaluate((note) => {
        const style = getComputedStyle(note);
        return { lines: Math.round((note.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 2) / parseFloat(style.lineHeight)), blur: style.backdropFilter, seeThrough: /\/\s*0?\.\d+\)|rgba\([^)]*, 0?\.\d+\)/.test(style.backgroundColor) };
      }), `one solid line at ${width}`).toEqual({ lines: 1, blur: "none", seeThrough: false });
      for (const mode of ["light", "dark"] as const) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${process.env.B1_SHOTS ?? "audit-shots"}/empty-map-${width}-${mode}.png` });
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
    }
  } finally {
    for (const row of saved) {
      await admin.q("update church_directory_entries set verified_at = $2 where tenant_id = $1", [row.tenant_id, row.verified_at]);
    }
    await admin.end();
  }
});

test("a map that cannot be downloaded leaves the Churches screen in place and can be tried again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // The map stays visible even when no church is listed; this test lists one to assert pins/reload after chunk failure.
  await publishListedChurch(page);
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
    const response = await route.fetch({ maxRetries: 1 });
    if (fail && (/maplibre/.test(route.request().url()) || (await response.text()).includes("data-church-cluster"))) return route.abort();
    await route.fulfill({ response });
  });
  await page.goto("/account/churches");
  const failed = page.locator("[data-map-failed]");
  await expect(failed).toContainText("Couldn't load the map");
  await expect(page.locator("[data-list-head]").getByRole("searchbox")).toBeVisible();
  await expect(page.locator("[data-church-list]")).toBeVisible();
  fail = false;
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(failed).toHaveCount(0);
  // Loaded, so it stays: a canvas alone is also there for a moment on a map that is about to be taken away.
  await expect(page.locator("[data-church-map-all] [data-map-loaded] canvas").first()).toBeAttached({ timeout: 30_000 });
});
