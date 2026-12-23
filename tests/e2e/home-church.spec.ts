import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06: a church's profile and the person's one home church. Screenshots at 390 and 1440 px go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

async function audit(page: Page, name: string, scheme: string) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} ${width} horizontal scroll`).toBe(true);
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true, animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

/** Our own drawings for the cover and the logo (no upload): the two image addresses are answered in the browser, and the map from the test extract. */
const art = (name: string) => readFileSync(`tests/fixtures/church/${name}.svg`, "utf8");
const extract = readFileSync("tests/fixtures/map/city.pmtiles");
async function servePictures(page: Page) {
  await page.route("**/api/public/ministries/*/profile/images/*", (route) => route.fulfill({ contentType: "image/svg+xml", body: art(route.request().url().endsWith("cover") ? "cover" : "logo") }));
  await page.route("**/map-dev/city.pmtiles", (route) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
    if (!start) return route.fulfill({ status: 416 });
    const last = Math.min(Number(end), extract.length - 1);
    return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream", headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
  });
}

type Church = { id: string; name: string };
/** Listed, verified synthetic churches: "full" has everything, "plain" no cover, "bare" only a name and a town. */
async function churches(browser: Browser, kinds: ("full" | "plain" | "bare")[]): Promise<Church[]> {
  const admin = await discoverAdmin(), made: Church[] = [];
  try {
    for (const kind of kinds) {
      const context = await browser.newContext({ baseURL: origin });
      const owner = await context.newPage();
      await signIn(owner, `hc-${randomUUID()}@example.invalid`);
      const name = `${kind === "full" ? "Grace" : kind === "plain" ? "Hope" : "River"} Chapel`;
      const id = (await (await owner.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
      const open = (value: unknown) => ({ value, visibility: "public" });
      const extra = kind === "bare" ? {} : {
        tradition: open("Baptist"), description: open("A synthetic church for tests. Everyone is welcome."), website: open("https://church.example.invalid"),
        phone: open("+00 000 000"), email: open("hello@example.invalid"), pastor: open("Pastor Sample"),
        socialLinks: open([{ label: "Instagram", url: "https://instagram.com/example" }, { label: "Facebook", url: "https://facebook.com/example" },
          { label: "YouTube", url: "https://youtube.com/@example" }, { label: "Podcast notes", url: "https://notes.example.invalid" }]),
      };
      const services = kind === "bare" ? [] : [{ day: 7, time: "10:00", name: "Morning service" }, { day: 7, time: "18:00", name: "Evening service" }, { day: 3, time: "19:30", name: "Prayer evening" }];
      const saved = await owner.request.put(`/api/workspaces/${id}/profile`, { headers, data: { version: 0, published: true, fields: { name: open(name), ...extra },
        locations: [{ name: "Hall", address1: "1 Example Road", city: "Valletta", region: "South East", postalCode: "VLT 0000", country: "Malta", primary: true, visibility: "public", services,
          ...(kind === "bare" ? {} : { latitude: 35.8989, longitude: 14.5137 }) }] } });
      expect(saved.ok(), await saved.text()).toBe(true);
      expect((await owner.request.put(`/api/workspaces/${id}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [id]);
      for (const field of kind === "full" ? ["logo", "cover"] : kind === "plain" ? ["logo"] : [])
        await admin.q("insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, $2, to_jsonb(gen_random_uuid()::text), 'public')", [id, field]);
      made.push({ id, name });
      await context.close();
    }
  } finally { await admin.end(); }
  return made;
}

const screen = (page: Page) => page.locator("[data-church-page]");

for (const scheme of ["light", "dark"] as const) {
  test(`a church profile, the home church choice and its removal, ${scheme}`, async ({ page, browser }) => {
    // Four sign-ins and first-time page compiles on a fresh dev server.
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: scheme });
    const [full, plain, bare] = await churches(browser, ["full", "plain", "bare"]);
    await servePictures(page);
    await signIn(page, `hc-${randomUUID()}@example.invalid`);
    const home = async () => (await (await page.request.get("/api/account/home-church")).json()).homeChurch?.id ?? null;

    await page.goto(`/account/churches/${full.id}`);
    await expect(screen(page).getByRole("heading", { name: full.name })).toBeVisible();
    await expect(screen(page).locator('[data-church-cover="image"] img')).toBeVisible();
    await expect(screen(page).getByRole("group", { name: "Sunday" })).toContainText(/Sunday.*Morning service.*10:00/);
    await expect(screen(page).getByRole("group", { name: "During the week" })).toContainText(/Wednesday.*Prayer evening/);
    // A still street map around the pin, only where there is one; tapping it starts directions. No coordinates are written anywhere.
    await expect(screen(page).locator("[data-church-map] [data-map-loaded]")).toBeVisible();
    await expect(screen(page).getByRole("button", { name: "Directions on the map" })).toBeVisible();
    // The small preview starts with its credit folded into the (i).
    await expect(screen(page).locator("[data-church-map] .maplibregl-ctrl-attrib")).not.toHaveClass(/maplibregl-compact-show/);
    await expect(screen(page)).not.toContainText(/35\.89|14\.51/);
    // Centred on a wide screen, inside the free app's shell.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/account/churches");
    // Directions and the home church choice side by side, equal widths.
    const [go, choose] = await Promise.all(["Directions", "Set as my home church"].map((name) => screen(page).getByRole("button", { name, exact: true }).boundingBox()));
    expect([go!.y, go!.height]).toEqual([choose!.y, choose!.height]);
    expect(Math.abs(go!.width - choose!.width)).toBeLessThanOrEqual(1);
    const column = (await screen(page).boundingBox())!, main = (await page.locator("#main-content").boundingBox())!;
    expect(Math.abs((column.x - main.x) - (main.x + main.width - column.x - column.width))).toBeLessThanOrEqual(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(screen(page).getByRole("region", { name: "Pastor" })).toContainText("Pastor Sample");
    await expect(screen(page).locator("[data-church-socials] a")).toHaveCount(4);
    await expect(screen(page).getByRole("link", { name: `${full.name} on Instagram` })).toHaveAttribute("referrerpolicy", "no-referrer");
    await expect(screen(page).getByRole("link", { name: "Podcast notes" })).toBeVisible();
    await expect(screen(page).getByRole("heading", { name: "Serving" })).toHaveCount(0);
    for (const control of [screen(page).getByRole("button", { name: "Directions", exact: true }), screen(page).getByRole("button", { name: "Set as my home church" }), screen(page).locator("[data-church-socials] a").first()])
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await audit(page, "church-profile", scheme);

    await screen(page).getByRole("button", { name: "Set as my home church" }).click();
    await expect.poll(home).toBe(full.id);
    await expect(screen(page).getByText("Your home church")).toBeVisible();

    await page.goto(`/account/churches/${plain.id}`);
    await expect(screen(page).locator('[data-church-cover="none"]')).toBeVisible();
    await expect(screen(page).locator("[data-church-map] [data-map-loaded]")).toBeVisible();
    await audit(page, "church-profile-no-cover", scheme);
    await screen(page).getByRole("button", { name: "Set as my home church" }).click();
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText(full.name);
    await question.getByRole("button", { name: "Replace" }).click();
    await expect.poll(home).toBe(plain.id);
    await screen(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Remove as home church" }).click();
    await expect.poll(home).toBeNull();

    // Very little data: nothing empty is drawn.
    await page.goto(`/account/churches/${bare.id}`);
    await expect(screen(page).getByRole("heading", { name: bare.name })).toBeVisible();
    for (const name of ["Services", "Pastor", "About", "Contact", "Communities", "Events"]) await expect(screen(page).getByRole("heading", { name })).toHaveCount(0);
    await expect(screen(page).locator("[data-church-map]")).toHaveCount(0);
    await audit(page, "church-profile-little", scheme);
  });
}

const phones = [
  ["Android", "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36"],
  ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"],
  ["desktop", ""],
] as const;

test("Directions opens the maps app of the device and sends no position of ours", async ({ browser }) => {
  test.setTimeout(240_000);
  const [church] = await churches(browser, ["plain"]);
  for (const [device, userAgent] of phones) {
    const context = await browser.newContext({ baseURL: origin, ...(userAgent ? { userAgent, hasTouch: true, viewport: { width: 390, height: 844 } } : {}) });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const state = window as unknown as { opened: string[]; asked: number };
      state.opened = []; state.asked = 0;
      window.open = (url) => { state.opened.push(String(url)); return null; };
      navigator.geolocation.getCurrentPosition = () => { state.asked += 1; };
    });
    await signIn(page, `hc-${randomUUID()}@example.invalid`);
    await page.goto(`/account/churches/${church.id}`);
    const directions = screen(page).getByRole("button", { name: "Directions", exact: true });
    await expect(directions).toBeVisible();
    if (device === "desktop") {
      await directions.click();
      const [url] = await page.evaluate(() => (window as unknown as { opened: string[] }).opened);
      expect(new URL(url).searchParams.get("destination")).toContain("35.8989");
      expect(url).not.toContain("origin=");
    } else if (device === "iPhone") {
      await directions.click();
      await expect(page.getByRole("link", { name: "Apple Maps" })).toHaveAttribute("href", /^https:\/\/maps\.apple\.com\/\?daddr=/);
      await expect(page.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/dir\//);
    } else {
      // Android: a geo: address the phone hands to its own maps app; the browser here has none, so the page stays.
      const asked = page.waitForEvent("console", { predicate: (message) => /geo:/.test(message.text()), timeout: 5_000 }).catch(() => null);
      await directions.click();
      await asked;
      await expect(screen(page)).toBeVisible();
    }
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked), device).toBe(0);
    await context.close();
  }
});
