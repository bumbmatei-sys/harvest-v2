import { expect as base, test, type Locator, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Harvest Mobile M2 (founder, 4 Dec 2026): the free (personal) app's phone menu on public Discover and the shared Coming soon screen. The M1 shell
// pieces configured with the free menu definition: profile button, section pill and app search on top; page pills above the five bottom tabs.
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} scroll`).toBe(true);
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}
/** Every control of the free menu (header and dock) is at least 44px; the content keeps room above the fixed dock. */
async function expectMenuTargets(page: Page) {
  const small = await page.evaluate(() => [...document.querySelectorAll("[data-free-phone-header] :is(a[href],button), [data-phone-dock] :is(a[href],button)")].filter((element) => {
    const box = element.getBoundingClientRect(), after = getComputedStyle(element, "::after");
    // Pills keep a 44px tap area through an invisible ::after (page-pills.tsx, section-pills.tsx).
    const extra = after.position === "absolute" ? Math.max(0, -parseFloat(after.top || "0")) + Math.max(0, -parseFloat(after.bottom || "0")) : 0;
    return box.width > 0 && (box.height + extra < 43.5 || box.width < 32);
  }).map((element) => `${element.getAttribute("aria-label") ?? element.textContent?.trim()} ${Math.round(element.getBoundingClientRect().height)}`));
  expect(small).toEqual([]);
  const room = await page.evaluate(() => ({ pad: parseFloat(getComputedStyle(document.querySelector("main")!).paddingBottom), dock: document.querySelector("[data-phone-dock]")!.getBoundingClientRect().height }));
  expect(room.pad).toBeGreaterThanOrEqual(room.dock);
}

test("free app phone menu: profile, Discover pill, app search, type pills, bottom tabs and Coming soon", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/discover?q=prayer");
  const header = page.locator("[data-free-phone-header]"), dock = page.locator("[data-phone-dock]");
  // Top bar: the visitor's profile button signs in and comes back; the one section pill reads Discover; the search button opens the app search.
  await expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fdiscover%3Fq%3Dprayer");
  await expect(header.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
  // Dock: the type pills (the open search kept), then the five tabs with Discover open; no + button for a visitor (FA-3: signed-in main screens only).
  const pills = header.getByRole("navigation", { name: "Sections" }), tabs = dock.getByRole("navigation", { name: "Main menu" });
  await expect(pills.getByRole("link")).toHaveText(["All", "Communities", "Courses", "Products"]);
  await expect(pills.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
  await expect(pills.getByRole("link", { name: "Courses" })).toHaveAttribute("href", "/discover?q=prayer&type=course");
  await expect(tabs.getByRole("link")).toHaveText(["Home", "Discover", "Library", "Bible", "Events"]);
  await expect(tabs.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/sign-in?next=%2Faccount%2Fwelcome");
  await expect(page.locator("[data-phone-create]")).toHaveCount(0);
  // The open tab and pill draw the plain outline icon, no fill (founder, 11 Dec 2026), on their soft selection pill; closed ones have no pill.
  const look = (link: Locator) => link.evaluate((el) => {
    const svg = el.querySelector("svg")!, style = getComputedStyle(svg);
    const filled = (bg: string) => bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
    // The bottom bar draws the open tab's selection on a ::before (the 58px bar), the earlier bar on a span.
    const pill = [el, ...el.querySelectorAll("span")].some((node) => filled(getComputedStyle(node).backgroundColor)) || filled(getComputedStyle(el, "::before").backgroundColor);
    return { kind: svg.getAttribute("data-nav-icon"), fill: style.fill, opacity: style.fillOpacity, pill };
  });
  for (const open of [tabs.getByRole("link", { name: "Discover" })]) expect(await look(open)).toEqual({ kind: "open", fill: "none", opacity: "1", pill: true });
  for (const closed of [tabs.getByRole("link", { name: "Library" })]) expect(await look(closed)).toEqual({ kind: "closed", fill: "none", opacity: "1", pill: false });
  // The desktop type pills are not shown on a phone.
  await expect(page.getByRole("navigation", { name: "Type" })).toBeHidden();
  await expectMenuTargets(page);
  await audit(page, "free-discover");
  await page.waitForFunction(() => { const c = document.querySelector("[data-phone-search]"); return !!c && Object.keys(c).some((k) => k.startsWith("__reactProps")); });
  await header.getByRole("button", { name: "Search Harvest" }).click();
  const sheet = page.getByRole("dialog", { name: "Search Harvest" });
  await expect(sheet.getByRole("link", { name: "Courses" })).toBeVisible();
  // Bible > Read is built (12 Dec 2026); Plans is not, so search leaves it out.
  await expect(sheet.getByRole("link", { name: "Read", exact: true })).toHaveAttribute("href", "/bible");
  await expect(sheet.getByRole("link", { name: "Plans", exact: true })).toHaveCount(0);
  await sheet.getByRole("searchbox").fill("your");
  await expect(sheet.getByRole("link", { name: "Yours" })).toBeVisible();
  await page.keyboard.press("Escape");
  // A type pill changes the search's type.
  await pills.getByRole("link", { name: "Courses" }).click();
  await expect(page).toHaveURL(/\/discover\?q=prayer&type=course$/);
  await expect(pills.getByRole("link", { name: "Courses" })).toHaveAttribute("aria-current", "page");
  // Bible and Events open the shared Coming soon screen in the same menu (Library's pills open built screens; the Library address still renders it).
  // The Bible tab opens the reader (Bible reader screens, 12 Dec 2026); its Plans pill still opens Coming soon.
  await tabs.getByRole("link", { name: "Bible" }).click();
  await expect(page).toHaveURL(/\/bible$/);
  await expect(tabs.getByRole("link", { name: "Bible" })).toHaveAttribute("aria-current", "page");
  await page.goto("/coming-soon/bible");
  await expect(page.getByRole("heading", { name: "Coming soon" })).toBeVisible();
  await expect(header.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Read", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Bible" })).toHaveAttribute("aria-current", "page");
  await expect(pills.getByRole("link")).toHaveText(["Read", "Plans", "Bookmarks"]);
  await expectMenuTargets(page);
  await audit(page, "free-coming-soon");
  for (const tab of ["library", "events"]) {
    await page.goto(`/coming-soon/${tab}`);
    await expect(page.getByRole("heading", { name: "Coming soon" })).toBeVisible();
  }
  expect((await page.request.get("/coming-soon/home")).status()).toBe(404);
  // Desktop keeps the public header and the type pills; the free menu is phones only.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/discover");
  await expect(page.getByRole("navigation", { name: "Type" })).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await expect(header).toBeHidden();

  // Signed in: the profile button opens the account menu, and Home opens the free-account home.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  await signIn(member);
  await member.goto("/discover");
  await member.waitForFunction(() => { const c = document.querySelector("[data-free-account]"); return !!c && Object.keys(c).some((k) => k.startsWith("__reactProps")); });
  await expect(member.locator("[data-phone-dock]").getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/account/welcome");
  await member.locator("[data-free-phone-header]").getByRole("button", { name: "Your account" }).click();
  // M10: the account menu opens full screen (grouped rows; the rest is covered by m10-personal-home-phone.spec.ts).
  const menu = member.getByRole("dialog", { name: "Your account" });
  await expect(menu.getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/account/profile");
  await expect(menu.getByRole("link", { name: "Your communities" })).toHaveAttribute("href", "/account/communities");
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
  await audit(member, "free-account-menu");
  await context.close();
  expect(errors).toEqual([]);
});
