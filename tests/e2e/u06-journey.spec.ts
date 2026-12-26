import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// The whole of U06 in one walk, on a phone: a church sets up its profile and asks for its listing, Harvest staff approve it; a person finds it by
// filter and area, makes it their home church and writes to it, and is answered; the church finds a minister and invites them, and they answer.
// Synthetic people and places only. Nothing is emailed by any of it.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const extract = readFileSync("tests/fixtures/map/city.pmtiles");
/** The street map's one file, answered by byte range from the small test extract. */
async function serveTiles(page: Page) {
  await page.route("**/map-dev/city.pmtiles", (route) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
    if (!start) return route.fulfill({ status: 416 });
    const last = Math.min(Number(end), extract.length - 1);
    return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream", headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
  });
}
async function newPerson(browser: Browser, name: string) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const email = `u06-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  return { context, page, email };
}

test("a church is listed, found, written to and answered, and invites a minister who answers", async ({ browser }) => {
  test.setTimeout(420_000);
  const church = `Lantern Chapel ${randomUUID().slice(0, 6)}`, minister = `Sorin Vale ${randomUUID().slice(0, 6)}`;
  const admin = await discoverAdmin();
  const owner = await newPerson(browser, "Mara Ionescu"), staff = await newPerson(browser, "Staff Person"),
    person = await newPerson(browser, "Daniel Okoro"), worker = await newPerson(browser, minister);
  try {
    const tenant = (await (await owner.page.request.post("/api/workspaces", { headers, data: { name: church, audience: "church" } })).json()).tenantId as string;
    const settings = owner.page.getByRole("dialog", { name: "Settings", exact: true }).locator("[data-settings-content]");
    const saved = async () => (await owner.page.request.get(`/api/workspaces/${tenant}/profile`)).json();

    // The church sets up its profile.
    await owner.page.goto(`/workspaces/${tenant}/home?settings=ministry/church`);
    await settings.getByRole("combobox", { name: "Denomination" }).selectOption("Baptist");
    await settings.getByLabel("Add a language").selectOption("ro");
    await settings.getByRole("switch", { name: "Step-free entrance" }).click();
    await settings.getByRole("switch", { name: "Publish church profile" }).click();
    await expect.poll(async () => { const p = await saved(); return [p.published, p.settings?.tradition?.visibility, p.settings?.languages?.value, p.settings?.accessibility?.value]; })
      .toEqual([true, "public", ["ro"], ["step_free"]]);
    // Its meeting place, with the pin and a Wednesday service (the pin screen has its own spec).
    const profile = await saved();
    expect((await owner.page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: profile.version, locations: [{ name: "Hall", address1: "1 Example Road", city: "Valletta", country: "Malta",
      primary: true, visibility: "public", latitude: 35.8995, longitude: 14.5128, services: [{ day: 3, time: "19:00", name: "Midweek" }] }] } })).ok()).toBe(true);

    // It asks for its listing; nobody finds it yet.
    await owner.page.goto(`/workspaces/${tenant}/home?settings=ministry/church`);
    const card = owner.page.locator("[data-church-listing]");
    await card.getByLabel("Website address").fill("lantern.example.invalid");
    await card.getByRole("checkbox").click();
    await card.getByRole("button", { name: "Send for review" }).click();
    await expect(card).toHaveAttribute("data-church-listing", "pending");
    expect((await person.page.request.get(`/api/public/churches/${tenant}`)).status()).toBe(404);

    // Harvest staff approve.
    await admin.grantStaff(staff.email, "admin");
    await staff.page.goto("/platform/churches");
    const waiting = staff.page.locator(`[data-staff-church="${tenant}"]`);
    await waiting.getByRole("button", { name: "Verify" }).click();
    await expect(waiting).toHaveCount(0);

    // A person finds it by filter and by area.
    await serveTiles(person.page);
    await person.page.addInitScript(() => { navigator.geolocation.getCurrentPosition = (ok) => ok({ coords: { latitude: 35.8995, longitude: 14.5128 } } as GeolocationPosition); });
    await person.page.goto("/account/churches");
    const map = person.page.locator("[data-church-map-all]"), drawer = person.page.locator("[data-church-drawer]"), filters = person.page.locator("[data-church-filters]");
    const row = drawer.getByTestId("church-row").filter({ hasText: church });
    await map.getByRole("button", { name: "List" }).click();
    await drawer.getByRole("button", { name: "Use my location" }).click();
    await expect(row.locator("[data-church-distance]")).toHaveCount(1);
    await drawer.getByRole("navigation", { name: "Church filters" }).getByRole("button", { name: "Filters" }).click();
    await filters.getByLabel("Denomination").selectOption("Baptist");
    await filters.getByLabel("Service day").selectOption("3");
    await filters.getByLabel("Language").selectOption("ro");
    await filters.getByRole("checkbox", { name: "Step-free entrance" }).click();
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(row).toHaveCount(1);
    await person.page.keyboard.press("Escape");
    await map.getByRole("button", { name: "Zoom in" }).click();
    await map.getByRole("button", { name: "Search this area" }).click();
    await row.click();

    // Home church, then a request to visit.
    await expect(person.page).toHaveURL(new RegExp(`/account/churches/${tenant}$`));
    const page = person.page.locator("[data-church-page]");
    await expect(page).toContainText("Romanian");
    await page.getByRole("button", { name: "Set as my home church" }).click();
    await expect(page.getByText("Your home church")).toBeVisible();
    await page.getByRole("button", { name: "More" }).click();
    await person.page.getByRole("menuitem", { name: "Ask to visit" }).click();
    const ask = person.page.locator("[data-ask-church]");
    await ask.getByLabel("Date").fill(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
    await ask.getByLabel("Message").fill("May I come on Wednesday?");
    await ask.getByRole("button", { name: "Check before sending" }).click();
    await ask.getByRole("button", { name: "Send" }).click();
    await expect(page.locator("[data-request]")).toContainText("Waiting");

    // The church answers from its Inbox.
    await owner.page.goto(`/workspaces/${tenant}/requests`);
    const request = owner.page.locator("[data-church-requests] [data-request]");
    await expect(request).toContainText("Daniel Okoro");
    await request.getByRole("textbox", { name: /Reply/ }).fill("Yes, the door opens at half past six.");
    await request.getByRole("button", { name: "Accept" }).click();
    await expect(request).toContainText("Accepted");
    await person.page.reload();
    await expect(page.locator("[data-request]")).toContainText("Yes, the door opens at half past six.");

    // A minister lists a profile for churches; the church finds and invites them.
    expect((await worker.page.request.put("/api/account/minister-profile", { headers, data: { ...blankMinisterProfile(minister), visibility: "churches", adult: true, roles: ["teacher"],
      availability: "available", availableUntil: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) } })).ok()).toBe(true);
    await owner.page.goto(`/workspaces/${tenant}/ministers`);
    const directory = owner.page.locator("[data-minister-directory]");
    await directory.getByRole("searchbox", { name: /Search/ }).fill(minister);
    await directory.getByRole("button", { name: new RegExp(minister) }).click();
    await owner.page.getByRole("button", { name: "Invite to serve" }).click();
    const invite = owner.page.locator("[data-invite-form]");
    await invite.getByLabel("Role or service").fill("Youth weekend");
    await invite.getByLabel("Message").fill("Would you teach at our youth weekend?");
    await invite.getByLabel("Travel").selectOption("covered");
    await invite.getByLabel("Pay").selectOption("honorarium");
    await invite.getByRole("button", { name: "Continue" }).click();
    await invite.getByRole("button", { name: "Send" }).click();
    await expect(owner.page.locator("[data-invite]")).toContainText("Waiting");

    // The minister answers.
    await worker.page.goto("/account/minister");
    const invitation = worker.page.locator("[data-invitation]");
    for (const text of [church, "Would you teach at our youth weekend?", "Travel covered", "Honorarium"]) await expect(invitation).toContainText(text);
    await invitation.getByRole("textbox", { name: /Reply/ }).fill("Gladly.");
    await invitation.getByRole("button", { name: "Accept" }).click();
    await expect(invitation).toContainText("Accepted");
    await owner.page.goto(`/workspaces/${tenant}/ministers`);
    await directory.getByRole("searchbox", { name: /Search/ }).fill(minister);
    await directory.getByRole("button", { name: new RegExp(minister) }).click();
    for (const text of ["Accepted", "Gladly."]) await expect(owner.page.locator("[data-invite]")).toContainText(text);
  } finally {
    await admin.end();
    await Promise.all([owner, staff, person, worker].map(({ context }) => context.close()));
  }
});
