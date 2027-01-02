import { showInDirectory } from "./helpers/directory";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// R5-6 and U06 Churches: the street map with every listed church and the list (the drawer on a phone) with a search and Filters (what is shown, distance and the rest); a row opens the
// church's page, which follows, unfollows and plans a visit from its ••• menu.
// Synthetic data only; staff verification is an ops step done on the privileged connection. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };

// The street map's one file, answered by byte range from the small test extract.
const extract = readFileSync("tests/fixtures/map/city.pmtiles");
async function serveTiles(page: Page) {
  await page.route("**/map-dev/city.pmtiles", (route) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
    if (!start) return route.fulfill({ status: 416 });
    const last = Math.min(Number(end), extract.length - 1);
    return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream", headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
  });
}

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).exclude(".maplibregl-canvas").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Churches: the map and list, follow and unfollow from the church page, search, distance, plan a visit", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const admin = await discoverAdmin();
  const suffix = randomUUID().slice(0, 6);
  const names = { grace: `Harbour Church ${suffix}`, hope: `Hilltop Fellowship ${suffix}`, far: `Northern Chapel ${suffix}` };
  const ids: Record<string, string> = {};
  try {
    for (const [name, city, times, latitude, longitude] of [[names.grace, "Orlando", ["Sunday 10:00"], 35.8995, 14.5128], [names.hope, "Winter Park", ["Sunday 11:00"], 35.884, 14.49], [names.far, "Tampa", ["Sunday 09:00"], 36.035, 14.512]] as const) {
      // One ministry per person: each church has its own signed-in owner.
      const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      const owner = await context.newPage();
      await signIn(owner, `r5c-${randomUUID()}@example.invalid`);
      expect((await owner.request.put("/api/account/profile", { headers, data: { name: "Ruth Lane", locale: null, cityRegion: null } })).ok()).toBe(true);
      const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
      const profile = await owner.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" }, tradition: { value: "Baptist", visibility: "public" }, ...(name === names.grace ? { languages: { value: ["ro"], visibility: "public" }, accessibility: { value: ["step_free", "parking"], visibility: "public" } } : {}) },
        locations: [{ name: "Main", address1: "1 Example Road", city, region: "Florida", country: "GB", serviceTimes: [...times], services: name === names.grace ? [{ day: 3, time: "19:00", name: "Midweek" }] : [], primary: true, visibility: "public", latitude, longitude }] } });
      expect(profile.ok(), await profile.text()).toBe(true);
      expect((await owner.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      ids[name] = tenant;
      await context.close();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await serveTiles(page);
    // One church has a picture, so the list shows what a row is made of.
    await page.route(`**/api/public/ministries/${ids[names.grace]}/profile/images/logo`, (route) => route.fulfill({ contentType: "image/svg+xml", body: readFileSync("tests/fixtures/church/logo.svg", "utf8") }));
    const sent: string[] = [];
    page.on("request", (request) => { if (request.url().includes("/api/public/churches/")) sent.push(request.postData() ?? ""); });
    await signIn(page, `r5c-${randomUUID()}@example.invalid`);
    await page.addInitScript(() => {
      const state = window as unknown as { asked: number };
      state.asked = 0;
      navigator.geolocation.getCurrentPosition = (ok) => { state.asked += 1; ok({ coords: { latitude: 35.89951234, longitude: 14.51248765 } } as GeolocationPosition); };
    });
    await page.goto("/account/churches");
    await expect(page.getByRole("heading", { name: "Directory", level: 1 })).toBeVisible();
    // The map first, with a pin for each church; the list is the drawer.
    const map = page.locator("[data-church-map-all]");
    await expect(map.locator("[data-map-loaded]")).toBeVisible();
    await expect(map.getByRole("button", { name: `Open ${names.grace}` })).toBeVisible();
    await expect(map.getByRole("button", { name: `Open ${names.hope}` })).toBeVisible();
    // A light page has a light map from the first visit: the map's colours must not be read before its stylesheet is there.
    await expect.poll(async () => {
      const shot = `data:image/png;base64,${(await map.screenshot()).toString("base64")}`;
      return page.evaluate(async (source) => {
        const image = new Image(); image.src = source; await image.decode();
        const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0, 1, 1);
        const [red, green, blue] = context.getImageData(0, 0, 1, 1).data; return (red! + green! + blue!) / 3;
      }, shot);
    }, { message: "the map's average brightness on a light page" }).toBeGreaterThan(160);
    // The map opens around the churches there are: the two pins are apart, not on top of each other.
    await expect.poll(async () => {
      const [a, b] = await Promise.all([names.grace, names.hope].map((name) => map.getByRole("button", { name: `Open ${name}` }).boundingBox()));
      return Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y);
    }).toBeGreaterThan(50);
    await audit(page, "churches-map");
    const drawer = page.locator("[data-church-drawer]"), rows = drawer.getByTestId("church-row");
    await map.getByRole("button", { name: "List" }).click();
    // A row: the picture, name and denomination only; no distance before the person shares where they are.
    await expect(rows.filter({ hasText: names.grace })).toHaveText(`${names.grace}Baptist`);
    // Logos are asked for only as their rows come into view; a church without one shows the icon.
    await expect(rows.filter({ hasText: names.grace }).locator("img")).toHaveAttribute("loading", "lazy");
    await expect(rows.filter({ hasText: names.hope }).locator("img")).toBeHidden();
    await expect(rows.filter({ hasText: names.hope }).locator("svg").first()).toBeVisible();
    await expect(drawer.locator("[data-church-distance]")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);
    // Everything that narrows the list is in Filters: no chips.
    await expect(drawer.getByRole("navigation")).toHaveCount(0);
    await showInDirectory(page, drawer, "following");
    await expect(drawer.getByText("You are not following any church")).toBeVisible();
    await showInDirectory(page, drawer, "all");
    // Distance needs to know where the person is: choosing one asks in the same tap, and a refusal leaves it as it was.
    const filterButton = drawer.getByRole("button", { name: /^Filters/ }), filters = page.locator("[data-church-filters]"), far = filters.getByLabel("Distance");
    await page.evaluate(() => {
      const state = window as unknown as { real: Geolocation["getCurrentPosition"] };
      state.real = navigator.geolocation.getCurrentPosition;
      navigator.geolocation.getCurrentPosition = (_ok, refused) => refused!({ code: 1 } as GeolocationPositionError);
    });
    await filterButton.click();
    await expect(far.locator("option")).toHaveCount(4);
    await expect(far).toHaveValue("");
    const third = (await far.locator("option").nth(2).getAttribute("value"))!;
    await far.selectOption(third);
    await expect(far).toHaveValue("");
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(drawer.getByRole("alert")).toBeVisible();
    await page.evaluate(() => { navigator.geolocation.getCurrentPosition = (window as unknown as { real: Geolocation["getCurrentPosition"] }).real; });
    await filterButton.click();
    await far.selectOption(third);
    await expect(far).toHaveValue(third);
    await audit(page, "churches-distance-chosen", "[data-church-filters]");
    await filters.getByRole("button", { name: "Show results" }).click();
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(1);
    await expect(drawer.getByRole("button", { name: "Filters 1" })).toBeVisible();
    // This spec's churches and position are its own (other specs list theirs elsewhere in the same database).
    await expect(rows.first()).toContainText(names.grace);
    await expect(rows.first().locator("[data-church-distance]")).toHaveText(/km|mi/);
    // The position leaves the device only to about 100 m: no number asked about has more than three decimals.
    const bodies = sent.filter((body) => body.includes('"point"'));
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body).toContain('"point":{"latitude":35.9,"longitude":14.512}');
    await audit(page, "churches-drawer", "[data-church-drawer]");
    // "Use my location" has done its job and leaves; a distance narrows the list and can be taken off again.
    await expect(drawer.getByRole("button", { name: "Use my location" })).toHaveCount(0);
    const grace = rows.filter({ hasText: names.grace }), hope = rows.filter({ hasText: names.hope }), farRow = rows.filter({ hasText: names.far });
    const distanceTo = async (index: number) => {
      await filterButton.click();
      const select = filters.getByLabel("Distance");
      await select.selectOption((await select.locator("option").nth(index).getAttribute("value")) ?? "");
      await filters.getByRole("button", { name: "Show results" }).click();
    };
    await distanceTo(1);
    await expect(farRow).toHaveCount(0);
    await expect(grace).toHaveCount(1);
    await distanceTo(0);
    await expect(farRow).toHaveCount(1);
    await filterButton.click();
    // The filters are asked of the database: only one of these three holds a service on Wednesday (other specs list theirs in the same database).
    await filters.getByLabel("Denomination").selectOption("Baptist");
    await filters.getByLabel("Service day").selectOption("3");
    await audit(page, "churches-filters", "[data-church-filters]");
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(grace).toHaveCount(1);
    await expect(hope).toHaveCount(0);
    await expect(farRow).toHaveCount(0);
    // With the list closed the map still says filters are on.
    await page.keyboard.press("Escape");
    await expect(map.getByRole("button", { name: "List · 2 filters on" })).toContainText("2");
    await audit(page, "churches-map-filtered", "[data-church-map-all]");
    await map.getByRole("button", { name: "List · 2 filters on" }).click();
    await drawer.getByRole("button", { name: "Filters 2" }).click();
    await page.route("**/api/public/churches/nearby", (route) => route.fulfill({ status: 500, json: {} }));
    await filters.getByLabel("Service day").selectOption("");
    await expect(page.getByText("Could not filter the churches")).toBeVisible();
    await expect(filters.getByLabel("Service day")).toHaveValue("3");
    await page.unroute("**/api/public/churches/nearby");
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(grace).toHaveCount(1);
    await expect(hope).toHaveCount(0);
    await drawer.getByRole("button", { name: "Filters 2" }).click();
    await filters.getByRole("button", { name: "Clear" }).click();
    // Language and access narrow the same way; every chosen thing must be offered.
    await filters.getByLabel("Language").selectOption("ro");
    await filters.getByRole("checkbox", { name: "Step-free entrance" }).click();
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(grace).toHaveCount(1);
    await expect(hope).toHaveCount(0);
        await drawer.getByRole("button", { name: "Filters 2" }).click();
    await filters.getByRole("checkbox", { name: "Hearing support" }).click();
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(grace).toHaveCount(0);
    // Every choice counts: a language and two facts are three.
    await drawer.getByRole("button", { name: "Filters 3" }).click();
    await filters.getByRole("button", { name: "Clear" }).click();
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(farRow).toHaveCount(1);
    await page.keyboard.press("Escape");

    // On a short screen the list is longer than the drawer: Filters keeps its size and can be tapped at once.
    await page.setViewportSize({ width: 390, height: 360 });
    // A message from the steps above would lie over the drawer's top on so short a screen: wait until it is gone.
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
    await map.getByRole("button", { name: "List" }).click();
    expect((await filterButton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await showInDirectory(page, drawer, "following");
    await showInDirectory(page, drawer, "all");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });
    // A search that matches nothing says so on the map, where the list is closed.
    await page.getByRole("searchbox", { name: "Search churches" }).fill(`nothing ${suffix}`);
    await expect(map.locator("[data-church-none]")).toHaveText("No churches found");
    await expect(map.locator("[data-church-pin]")).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Search churches" }).fill("");
    await expect(map.locator("[data-church-none]")).toHaveCount(0);

    // Zooming the map on a phone offers the same search; its result opens in the drawer.
    // Searching an area looks for what is there: a name typed before is cleared.
    await page.getByRole("searchbox", { name: "Search churches" }).fill(names.grace);
    await page.waitForTimeout(1200);
    await map.getByRole("button", { name: "Zoom in" }).click();
    await audit(page, "churches-search-area", "[data-church-map-all]");
    await map.getByRole("button", { name: "Search this area" }).click();
    await expect(drawer.getByRole("button", { name: "Show all churches" })).toBeVisible();
    await expect(drawer.getByRole("searchbox", { name: "Search churches" })).toHaveValue("");
    await audit(page, "churches-area-results", "[data-church-drawer]");
    await drawer.getByRole("button", { name: "Show all churches" }).click();
    await page.keyboard.press("Escape");

    // Churches has no settings of its own: no row that would lead to an empty page, and the old address opens Settings.
    await expect(page.getByRole("link", { name: "Application settings" })).toHaveCount(0);
    await page.goto("/account/preferences/apps/churches");
    await expect(page).toHaveURL(/\/account\/profile\?settings=/);
    // Only the personal tools have a place here.
    expect((await page.request.get("/account/preferences/apps/nope")).status()).toBe(404);

    // A row opens the church's page; following is in its ••• menu.
    await page.goto("/account/churches");
    await map.getByRole("button", { name: "List" }).click();
    await rows.filter({ hasText: names.hope }).click();
    await expect(page).toHaveURL(new RegExp(`/account/churches/${ids[names.hope]}$`));
    const church = page.locator("[data-church-page]"), more = church.getByRole("button", { name: "More" });
    await expect(church.getByRole("heading", { name: names.hope })).toBeVisible();
    await expect(church).toContainText("Sunday 11:00");
    await more.click();
    await page.getByRole("menuitem", { name: "Follow church" }).click();
    const followed = async () => ((await (await page.request.get("/api/account/churches")).json()).items as { ministryId: string; following: boolean }[]).filter((item) => item.following).map((item) => item.ministryId);
    await expect.poll(followed).toEqual([ids[names.hope]]);
    await page.goto("/account/churches");
    await map.getByRole("button", { name: "List" }).click();
    await showInDirectory(page, drawer, "following");
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(names.hope);

    // Search narrows by name or city, in the list and on the map.
    await showInDirectory(page, drawer, "all");
    await drawer.getByRole("searchbox", { name: "Search churches" }).fill("orlando");
    await expect(rows.filter({ hasText: names.grace })).toBeVisible();
    await expect(rows.filter({ hasText: names.hope })).toHaveCount(0);
    // A town finds the church on the map too, not only in the list.
    await page.keyboard.press("Escape");
    await expect(map.getByRole("button", { name: `Open ${names.grace}` })).toBeVisible();
    await expect(map.getByRole("button", { name: `Open ${names.hope}` })).toHaveCount(0);

    // Unfollow from the church page empties the Following list.
    await page.goto(`/account/churches/${ids[names.hope]}`);
    await more.click();
    await page.getByRole("menuitem", { name: "Unfollow" }).click();
    await expect.poll(followed).toEqual([]);

    // Plan a visit opens its own sheet, filled in with the church, the person's next Sunday and the Sunday service time.
    await more.click();
    await page.getByRole("menuitem", { name: "Add to my calendar" }).click();
    const visit = page.locator("[data-church-visit]");
    const [today, sunday] = await page.evaluate(() => {
      const now = new Date(), iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return [iso(now), iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - now.getDay()) % 7))];
    });
    await expect(page.getByRole("dialog", { name: "Personal event" })).toBeVisible();
    await expect(visit.getByLabel("Event name")).toHaveValue(names.hope);
    await expect(visit.getByLabel("Date")).toHaveValue(sunday);
    await expect(visit.getByLabel("Date")).toHaveAttribute("min", today);
    await expect(visit.getByLabel("Time (optional)")).toHaveValue("11:00");
    await visit.getByLabel("Time (optional)").fill("10:00");
    await audit(page, "churches-visit", "[role=dialog]");
    await visit.getByRole("button", { name: "Add to calendar" }).click();
    await expect(page.getByText("Added to your calendar")).toBeVisible();
    const calendar = await (await page.request.get(`/api/account/calendar?from=${sunday}&to=${sunday}`)).json() as { reminders: { title: string; dueOn: string; dueTime: string | null }[] };
    expect(calendar.reminders.map(({ title, dueOn, dueTime }) => ({ title, dueOn, time: dueTime?.slice(0, 5) }))).toEqual([{ title: names.hope, dueOn: sunday, time: "10:00" }]);

    // The wide screen: the list beside the map, no drawer.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/account/churches");
    await expect(map.locator("[data-map-loaded]")).toBeVisible();
    await expect(page.locator("[data-church-list]").getByTestId("church-row").filter({ hasText: names.grace })).toBeVisible();
    await expect(map.getByRole("button", { name: "List" })).toBeHidden();
    await expect(map.getByRole("button", { name: `Open ${names.grace}` })).toBeVisible();
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      expect.soft((await new AxeBuilder({ page }).include("main").exclude(".maplibregl-canvas").analyze()).violations, `churches 1440 ${mode}`).toEqual([]);
      await page.screenshot({ path: `${dir}/churches-map-1440-${mode}.png` });
    }
    // The map reaches the foot of the window, and the list shows how far each church is once asked.
    const box = (await map.boundingBox())!;
    expect(900 - (box.y + box.height)).toBeGreaterThanOrEqual(0);
    expect(900 - (box.y + box.height)).toBeLessThanOrEqual(40);
    await page.locator("[data-church-list]").getByRole("button", { name: "Use my location" }).click();
    for (const name of [names.grace, names.hope]) await expect(page.locator("[data-church-list]").getByTestId("church-row").filter({ hasText: name }).locator("[data-church-distance]")).toHaveCount(1);
    // Looking somewhere else offers a search of what is in view; the list then holds those churches until "Show all".
    const listed = page.locator("[data-church-list]").getByTestId("church-row");
    await expect(map.getByRole("button", { name: "Search this area" })).toHaveCount(0);
    await page.waitForTimeout(600);
    await map.getByRole("button", { name: "Zoom in" }).click();
    await map.getByRole("button", { name: "Search this area" }).click();
    await expect(listed.filter({ hasText: names.far })).toHaveCount(0);
    await expect(listed.filter({ hasText: names.grace })).toBeVisible();
    await expect(map.getByRole("button", { name: "Search this area" })).toHaveCount(0);
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${dir}/churches-area-1440-${mode}.png` });
    }
    await page.locator("[data-church-list]").getByRole("button", { name: "Show all churches" }).click();
    await expect(listed.filter({ hasText: names.far })).toHaveCount(1);
    // A typed search brings what it found into view: the chapel 15 km away gets its pin, though the map was on the streets round the person.
    await expect(map.getByRole("button", { name: `Open ${names.far}` })).toHaveCount(0);
    const typed = page.locator("[data-list-head]").getByRole("searchbox");
    await typed.fill(names.far);
    await expect(map.getByRole("button", { name: `Open ${names.far}` })).toBeVisible();
    await typed.fill("");
    await page.locator("[data-list-head]").getByRole("button", { name: "Filters" }).click();
    const panelDistance = page.locator("[data-church-filters]").getByLabel("Distance");
    await panelDistance.selectOption((await panelDistance.locator("option").nth(2).getAttribute("value"))!);
    await page.locator("[data-church-filters]").getByRole("button", { name: "Show results" }).click();
    await page.locator("[data-list-head]").getByRole("button", { name: "Filters" }).click();
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      expect.soft((await new AxeBuilder({ page }).include("[role=dialog]").analyze()).violations, `church filters 1440 ${mode}`).toEqual([]);
      await page.screenshot({ path: `${dir}/churches-filters-1440-${mode}.png` });
    }
    await page.locator("[data-church-filters]").getByRole("button", { name: "Show results" }).click();
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${dir}/churches-distance-1440-${mode}.png` });
    }
    // Narrowed to this run's church: another church can stand on the very same spot.
    await page.locator("[data-list-head]").getByRole("searchbox").fill(names.grace);
    await expect(map.locator("[data-church-pin]")).toHaveCount(1);
    await map.getByRole("button", { name: `Open ${names.grace}` }).click();
    await expect(page).toHaveURL(new RegExp(`/account/churches/${ids[names.grace]}$`));

    // Location refused: it says so and the list is as before. A street map that fails: the list is the whole screen.
    await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, denied) => denied?.({ code: 1 } as GeolocationPositionError); });
    await page.goto("/account/churches");
    const list = page.locator("[data-church-list]");
    await list.getByRole("button", { name: "Use my location" }).click();
    await expect(list.getByRole("alert")).toHaveText("Your location is not available");
    await expect(list.getByTestId("church-row").filter({ hasText: names.grace }).locator("[data-church-distance]")).toHaveCount(0);
    await page.unroute("**/map-dev/city.pmtiles");
    await page.route("**/map-dev/city.pmtiles", (route) => route.fulfill({ status: 500 }));
    await page.goto("/account/churches");
    await expect(map).toHaveCount(0);
    await expect(list.getByTestId("church-row").filter({ hasText: names.grace })).toBeVisible();
  } finally { await admin.end(); }
});

test("a street map file that cannot be read leaves the list and a page that goes quiet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `r5c-${randomUUID()}@example.invalid`);
  let open = 0;
  page.on("request", (request) => { if (request.url().endsWith(".pmtiles")) open += 1; });
  page.on("requestfinished", (request) => { if (request.url().endsWith(".pmtiles")) open -= 1; });
  page.on("requestfailed", (request) => { if (request.url().endsWith(".pmtiles")) open -= 1; });
  await page.goto("/account/churches");
  await page.waitForLoadState("networkidle", { timeout: 30_000 });
  await expect(page.locator("[data-church-list]")).toBeVisible();
  await expect(page.locator("[data-church-map-all]")).toHaveCount(0);
  expect(open).toBe(0);
});

test("a filtered list that does not fit says so: Show more goes on until there are no more", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/map-dev/city.pmtiles", (route) => route.fulfill({ status: 500 }));
  // Made-up answers: five pages of one church each, so the list stops after the four it reads at a time.
  const church = (n: number) => ({ ministryId: `00000000-0000-4000-8000-00000000000${n}`, name: `Paged Church ${n}`, distanceKm: null, fields: {}, locations: [] });
  await page.route("**/api/public/churches/nearby", (route) => {
    const after = (route.request().postDataJSON() as { after: { km: number } | null }).after?.km ?? 0;
    return route.fulfill({ json: { items: [church(after + 1)], next: after + 1 < 5 ? { km: after + 1, id: church(after + 1).ministryId } : null } });
  });
  await signIn(page, `r5c-${randomUUID()}@example.invalid`);
  // The server draws the list before the page is interactive; the map file is only asked for afterwards, and its failure then leaves the list alone.
  const tried = page.waitForResponse("**/map-dev/city.pmtiles");
  await page.goto("/account/churches");
  await tried;
  await expect(page.locator("[data-church-map-all]")).toHaveCount(0);
  const list = page.locator("[data-church-list]"), rows = list.getByTestId("church-row"), more = list.getByRole("button", { name: "Show more" });
  await expect(more).toHaveCount(0);
  // With no map the phone's list stands alone, and Filters is in the header.
  await page.getByRole("button", { name: "Filters" }).filter({ visible: true }).click();
  await page.locator("[data-church-filters]").getByLabel("Service day").selectOption("7");
  await page.locator("[data-church-filters]").getByRole("button", { name: "Show results" }).click();
  await expect(rows.filter({ hasText: "Paged Church" })).toHaveCount(4);
  await more.click();
  await expect(rows.filter({ hasText: "Paged Church" })).toHaveCount(5);
  await expect(more).toHaveCount(0);
});

test("a choice made in the header's Filters is shown on a phone: the list opens, and a refused location says why", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveTiles(page);
  await signIn(page, `r5c-${randomUUID()}@example.invalid`);
  await page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, refused) => refused!({ code: 1 } as GeolocationPositionError); });
  await page.goto("/account/churches");
  await expect(page.locator("[data-church-map-all] [data-map-loaded]")).toBeVisible();
  const header = page.getByRole("button", { name: /^Filters/ }).filter({ visible: true }), filters = page.locator("[data-church-filters]"), drawer = page.locator("[data-church-drawer]");
  await header.click();
  const far = filters.getByLabel("Distance");
  await far.selectOption((await far.locator("option").nth(1).getAttribute("value"))!);
  await expect(filters.getByRole("alert")).toContainText("Your location is not available");
  await expect(far).toHaveValue("");
  await expect(drawer).toHaveCount(0);
  await filters.getByLabel("Show", { exact: true }).selectOption("following");
  await filters.getByRole("button", { name: "Show results" }).click();
  await expect(drawer.getByText("You are not following any church")).toBeVisible();
});
