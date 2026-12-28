import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// U06 step 5: the ministers directory for a person and for a verified church. Screenshots at 390 and 1440 px go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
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
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled", scale: "device" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

// Made-up people with drawn portraits: nothing here is a real person or a real photo.
const people = [
  { name: "Ana Verde", visibility: "public", roles: ["teacher"], skills: ["Youth work"], denomination: "Baptist", country: "RO", about: "I teach and help with young people.", colour: "#7c9a83" },
  { name: "Ben Carter", visibility: "churches", roles: ["pastor"], skills: ["Preaching"], denomination: "Pentecostal", country: "GB", about: "I serve small congregations that are between pastors.", colour: "#8a86b0" },
  { name: "Clara Mihai", visibility: "public", roles: ["worship_leader"], skills: ["Choir"], country: "RO", about: "I lead worship and train new singers.", colour: "#b98b6b" },
  { name: "Daniel Okoro", visibility: "public", roles: ["evangelist"], skills: ["Outreach"], country: "NG", about: "I run street and campus outreach.", colour: "#6f93a8" },
  { name: "Elena Novak", visibility: "public", roles: ["volunteer"], skills: ["Family care"], country: "PL", about: "I walk with couples and families.", colour: "#a87f92" },
  { name: "Filip Stan", visibility: "public", roles: ["worker"], skills: ["Camps"], country: "MD", about: "I organise youth camps and weekends.", colour: "#8f9b6a" },
] as const;

const portrait = (colour: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${colour}"/>
  <circle cx="128" cy="104" r="50" fill="#f1e4d6"/><path d="M36 256c6-62 48-86 92-86s86 24 92 86z" fill="#f7f3ee"/><path d="M76 104c-2-44 24-66 56-66 30 0 52 20 48 62-16-4-30-14-40-30-14 20-38 32-64 34z" fill="#4a3b33"/></svg>`)).webp().toBuffer();

/** The people list themselves through the app; the portrait is put on the account directly. Returns a function that hides them again. */
async function ministers(browser: Browser) {
  const emails: string[] = [], admin = await discoverAdmin();
  for (const person of people) {
    const context = await browser.newContext({ baseURL: origin });
    const page = await context.newPage(), email = `md-${randomUUID()}@example.invalid`;
    await signIn(page, email);
    const body = { ...blankMinisterProfile(person.name), visibility: person.visibility, adult: true, showPhoto: true, roles: [...person.roles], skills: [...person.skills], languages: ["ro", "en"], country: person.country, denomination: "denomination" in person ? person.denomination : null, about: person.about, availability: "available" as const, availableUntil: new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10) };
    const saved = await page.request.put("/api/account/minister-profile", { headers, data: body });
    expect(saved.ok(), await saved.text()).toBe(true);
    await context.close();
    await admin.q("insert into user_profiles (user_id, photo, photo_mime, photo_hash) select id, $2, 'image/webp', repeat('a', 64) from users where email = $1 on conflict (user_id) do update set photo = excluded.photo, photo_mime = excluded.photo_mime, photo_hash = excluded.photo_hash", [email, await portrait(person.colour)]);
    emails.push(email);
  }
  return async () => {
    await admin.q("update minister_profiles set visibility = 'hidden' where user_id in (select id from users where email = any($1))", [emails]);
    await admin.end();
  };
}

/** A verified, listed church owned by a new person; returns that owner's page. */
async function church(browser: Browser) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
  const page = await context.newPage();
  await signIn(page, `md-${randomUUID()}@example.invalid`);
  const name = `Grace Chapel ${randomUUID().slice(0, 4)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] } });
  expect(saved.ok(), await saved.text()).toBe(true);
  expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
  const admin = await discoverAdmin();
  try { await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]); } finally { await admin.end(); }
  return { context, page, tenant };
}

for (const scheme of ["light", "dark"] as const) {
  test(`a person sees public ministers only; a verified church also sees "churches only" and keeps a shortlist, ${scheme}`, async ({ page, browser }) => {
    // Four sign-ins and first-time page compiles on a fresh dev server.
    test.setTimeout(360_000);
    await page.emulateMedia({ colorScheme: scheme });
    const [open, closed] = [people[0].name, people[1].name];
    const hide = await ministers(browser);

    const visitor = `md-${randomUUID()}@example.invalid`;
    await signIn(page, visitor);
    // From Home: "Find a church", then the switch to Ministers.
    const onboarded = await discoverAdmin();
    try { await onboarded.q("insert into user_profiles (user_id, onboarding_skipped_at) select id, now() from users where email = $1 on conflict (user_id) do update set onboarding_skipped_at = now()", [visitor]);
    } finally { await onboarded.end(); }
    // This person has closed the one-time welcome card (welcome-card.spec.ts covers it), so Home shows its church row.
    expect((await page.request.put("/api/account/home-prefs", { headers, data: { welcomeClosed: true } })).ok()).toBe(true);
    await page.goto("/account/welcome");
    const find = page.locator("[data-home-church]");
    await expect(find).toContainText("Find a church");
    await audit(page, "home-find-church", scheme);
    await find.click();
    await expect(page).toHaveURL(/\/account\/churches/);
    const switcher = page.getByRole("navigation", { name: "Directory" });
    await audit(page, "churches-switch", scheme);
    // On a phone the header title opens the Directory sheet switching between Churches and Ministers; from 1024px the two chips switch.
    const phoneTitle = page.locator("[data-phone-header-row] button[data-phone-identity]").filter({ visible: true });
    if (await phoneTitle.count()) { await phoneTitle.first().click(); await page.getByRole("dialog").getByRole("link", { name: "Ministers" }).click(); }
    else await switcher.getByRole("link", { name: "Ministers" }).click();
    await expect(page).toHaveURL(/\/account\/ministers/);
    await expect(switcher.getByRole("link", { name: "Ministers" })).toHaveAttribute("aria-current", "page");
    const directory = page.locator("[data-minister-directory]"), search = page.getByRole("searchbox", { name: /Search/ }).filter({ visible: true });
    await expect(search).toBeVisible();
    await expect(directory.getByRole("button", { name: new RegExp(open) })).toBeVisible();
    await expect(directory.getByRole("button", { name: new RegExp(closed) })).toHaveCount(0);
    // Portraits of the five public ones are in before any picture is taken.
    await expect(directory.locator("[data-slot=item] img")).toHaveCount(5);
    await audit(page, "ministers-person", scheme);
    await page.getByRole("button", { name: "Filters" }).filter({ visible: true }).click();
    const panel = page.locator("[data-minister-filters]");
    await panel.getByLabel("Denomination").selectOption("Baptist");
    await audit(page, "ministers-filters", scheme);
    await panel.getByRole("button", { name: "Done" }).click();
    await expect(directory.locator("[data-slot=item]")).toHaveCount(1);
    await page.getByRole("button", { name: /Filters/ }).filter({ visible: true }).click();
    await panel.getByRole("button", { name: "Reset" }).click();
    await panel.getByRole("button", { name: "Done" }).click();
    await expect(directory.locator("[data-slot=item] img")).toHaveCount(5);
    await directory.getByRole("button", { name: new RegExp(open) }).click();
    const detail = page.locator("[data-minister-detail]");
    await expect(detail).toContainText("I teach and help with young people.");
    await expect(detail.locator("img")).toHaveCount(1);
    await expect(detail.getByRole("button", { name: "Shortlist" })).toHaveCount(0);
    await audit(page, "ministers-profile", scheme);
    await detail.getByRole("button", { name: "Report" }).click();
    const report = page.locator("[data-minister-report]");
    await report.getByRole("button", { name: "Send" }).click();
    await expect(report).toHaveCount(0);

    const owner = await church(browser);
    await owner.page.emulateMedia({ colorScheme: scheme });
    await owner.page.goto(`/workspaces/${owner.tenant}/ministers`);
    const list = owner.page.locator("[data-minister-directory]");
    await expect(list.locator("[data-slot=item] img")).toHaveCount(6);
    // Nothing shortlisted yet says so in its own words.
    await list.getByRole("button", { name: "Filters" }).click();
    await owner.page.locator("[data-minister-filters]").getByRole("switch", { name: "Shortlisted only" }).click();
    await owner.page.locator("[data-minister-filters]").getByRole("button", { name: "Done" }).click();
    await expect(list.getByText("No one shortlisted yet")).toBeVisible();
    await audit(owner.page, "ministers-shortlist-empty", scheme);
    await list.getByRole("button", { name: /Filters/ }).click();
    await owner.page.locator("[data-minister-filters]").getByRole("button", { name: "Reset" }).click();
    await owner.page.locator("[data-minister-filters]").getByRole("button", { name: "Done" }).click();
    await list.getByRole("button", { name: new RegExp(closed) }).click();
    const shortlist = owner.page.locator("[data-minister-detail]").getByRole("button", { name: "Shortlist" });
    expect((await shortlist.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await shortlist.click();
    await expect(owner.page.locator("[data-minister-detail]").getByRole("button", { name: "Shortlisted" })).toHaveAttribute("aria-pressed", "true");
    await audit(owner.page, "ministers-church", scheme);
    await owner.context.close();
    await hide();
  });
}
