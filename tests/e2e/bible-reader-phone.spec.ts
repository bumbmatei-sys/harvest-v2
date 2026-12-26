import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { BrowserContextOptions } from "@playwright/test";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { closePageMenu, openPageMenu, phonePicker } from "./helpers/unified-nav";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Bible reader screens (free personal app; founder, 12 Dec 2026). The screens read the imported King James text through the public Bible routes;
// personal data is kept in the browser. Reader, Fonts and settings with the reading themes, book and chapter picker, Versions and
// Languages, verse actions, Saved verses and search, at 390 and 360 in light and dark (axe, 44px targets, no sideways scroll), and desktop 1440.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.BIBLE_SHOTS ?? "audit-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function scheme(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, colorScheme);
}
async function check(page: Page, name: string, width: number, mode: string, { scope = "main" }: { scope?: string } = {}) {
  await page.mouse.move(0, 0);
  // After a client-side chapter change the document title is streamed in with the page's metadata and can be empty for a moment; axe's document-title rule would catch that gap.
  await expect(page).toHaveTitle(/\S/);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${mode} scrolls sideways`).toBe(true);
  if (width < 1024) expect(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${width} ${mode} small targets`).toEqual([]);
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${shots}/${name}.png` });
async function phone(browser: Browser, width: number, storageState?: BrowserContextOptions["storageState"]) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", storageState });
  // Only Chromium has these permissions by name.
  if (browser.browserType().name() === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  return context.newPage();
}
/**
 * Immersive reading: scrolling down hides the top row and the tab bar and moves the chapter pill down to the bottom edge; scrolling up brings them
 * back. Shots: top, scrolled down, scrolled back up.
 */
async function immersive(page: Page, width: number, mode: string) {
  const html = page.locator("html"), toolbar = page.locator("[data-reader-toolbar]:visible"), tabs = page.locator("[data-phone-tabs]"), chapter = page.locator('[data-reader-bar=phone] [data-reader-chapter]:visible');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
  await rowFits(page, width, mode);
  await shot(page, `immersive-top-${width}-${mode}`);
  const above = (await chapter.boundingBox())!.y, tabTop = (await tabs.boundingBox())!.y;
  await page.mouse.move(width / 2, 400);
  // Mobile WebKit has no mouse wheel: there the page is scrolled from inside, which raises the same scroll events.
  const scroll = (by: number) => page.context().browser()?.browserType().name() === "webkit" ? page.evaluate((dy) => window.scrollBy(0, dy), by) : page.mouse.wheel(0, by);
  await scroll(700);
  await expect(html).toHaveAttribute("data-chrome-hidden", "");
  await expect(page.locator("[data-reader-top]")).toHaveAttribute("inert", "");
  await expect(toolbar).not.toBeInViewport();
  await expect(chapter).toBeInViewport();
  // One movement: the chapter pill moves down by the tab bar's space only (no second shift on top of the dock's).
  await expect.poll(async () => Math.round((await chapter.boundingBox())!.y - above)).toBe(71); // the dock's own height (founder, 22 Dec)
  const box = (await chapter.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(box.y + box.height).toBeGreaterThan(tabTop);
  await check(page, "reader immersive", width, mode);
  await shot(page, `immersive-down-${width}-${mode}`);
  await scroll(-200);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
  await expect(tabs).toBeInViewport();
  await expect.poll(async () => Math.round((await chapter.boundingBox())!.y)).toBe(Math.round(above));
  await expect(toolbar).toBeInViewport();
  await shot(page, `immersive-up-${width}-${mode}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
}
/** The Read, Plans and Saved pills and the round buttons share the top row without overlapping, and every pill shows in full. */
async function rowFits(page: Page, width: number, mode: string) {
  const pills = (await page.locator("[data-reader-pills]:visible").boundingBox())!, saved = (await page.locator('[data-reader-pill="bookmarks"]:visible').boundingBox())!;
  const search = (await page.locator("[data-reader-search]:visible").boundingBox())!, version = (await page.locator("[data-reader-version]:visible").boundingBox())!;
  expect(saved.x + saved.width, `${width} ${mode} pills overlap search`).toBeLessThanOrEqual(search.x + 1);
  expect(pills.x + pills.width, `${width} ${mode} pill group overlaps search`).toBeLessThanOrEqual(search.x + 1);
  expect(saved.x + saved.width, `${width} ${mode} Saved clipped`).toBeLessThanOrEqual(pills.x + pills.width + 1);
  expect(version.x + version.width, `${width} ${mode} version pill off screen`).toBeLessThanOrEqual(width);
}
/** Scrolls back to the top so the reader's top row is shown (it slides away while reading down). */
async function reveal(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator("html")).not.toHaveAttribute("data-chrome-hidden");
}
const verse = (page: Page, number: number) => page.locator(`[data-reader-text] [data-verse="${number}"]`).first();
/** A person has used the page. Until then a scroll is the page's own and keeps the top row and the tab bar, where Playwright's scroll-then-click lands under them. */
const inUse = (page: Page) => page.keyboard.press("Shift");
const pageColor = (page: Page) => page.evaluate(() => getComputedStyle(document.querySelector("#main-content")!.parentElement!).backgroundColor);

test("Bible reader screens on phones and desktop", async ({ browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];

  // A visitor reads without signing in: John 1 by default, no page title, the large chapter number, superscript verse numbers, added words in italics.
  let page = await phone(browser, 390);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/bible");
  await expect(verse(page, 14)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "John 1" })).toBeAttached();
  await expect(page.locator("[data-chapter-number]")).toHaveText("1");
  await expect(verse(page, 2).locator("sup")).toContainText("2");
  await expect(verse(page, 8).locator("em")).toHaveText("was sent");
  await expect(page.locator("[data-reader-version]:visible")).toHaveText("KJV");
  await expect(page.locator("[data-reader-bar=phone] [data-reader-chapter]:visible")).toHaveText("John 1");
  // The compact Read, Plans and Saved pills at the top left (Saved signs a visitor in first).
  const pills = page.locator("[data-reader-pills]:visible");
  expect(await pills.getByRole("link").evaluateAll((links) => links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]))).toEqual([
    ["Read", "/bible", "page"], ["Plans", "/bible/plans", null], ["Saved", "/sign-in?next=%2Faccount%2Fbible%2Fsaved", null]]);
  // No audio button anywhere on the reader.
  await expect(page.getByRole("button", { name: /audio|listen|play/i })).toHaveCount(0);
  await expect(page.locator("[data-app-dock]")).toBeVisible(); // Bible is a tool of the personal grid: the dock shows no destination as current
  await expect(page.locator("[data-app-dock] [aria-current=page]")).toHaveCount(0);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "reader visitor", 390, mode); await shot(page, `reader-visitor-390-${mode}`); }
  await scheme(page, "light");
  // A visitor's verse actions offer Copy and Share link, and sign-in to save.
  await inUse(page);
  await verse(page, 1).click();
  let actions = page.locator("[data-verse-actions]");
  await expect(actions.getByRole("heading", { name: "John 1:1" })).toBeVisible();
  await expect(actions.getByRole("link", { name: "Sign in to save verses" })).toHaveAttribute("href", /\/sign-in\?next=/);
  await expect(actions.locator("[data-highlight-color]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.context().close();

  // Signed in on a 390px phone.
  page = await phone(browser, 390);
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  actions = page.locator("[data-verse-actions]");
  await page.goto("/bible?v=KJV&ref=JHN.1");
  await expect(verse(page, 14)).toBeVisible();

  // Verse actions: highlight, bookmark, reflection, copy and share.
  await inUse(page);
  await verse(page, 2).click();
  await expect(actions.getByRole("heading", { name: "John 1:2" })).toBeVisible();
  await expect(actions.getByText("The same was in the beginning with God.")).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "verse actions", 390, mode, { scope: "[data-verse-actions]" }); await shot(page, `verse-actions-390-${mode}`); }
  await scheme(page, "light");
  await actions.getByRole("button", { name: "Green highlight" }).click();
  await expect(page.getByText("Highlighted")).toBeVisible();
  await expect(actions.getByRole("button", { name: "Green highlight" })).toHaveAttribute("aria-pressed", "true");
  await actions.getByRole("button", { name: "Save bookmark" }).click();
  await expect(actions.getByRole("button", { name: "Remove bookmark" })).toBeVisible();
  await actions.getByRole("button", { name: "Write a note" }).click();
  await actions.getByRole("textbox", { name: "Note on John 1:2" }).fill("He was there from the start.");
  await shot(page, "verse-reflection-390-light");
  await actions.getByRole("button", { name: "Save", exact: true }).click();
  await expect(actions.locator("[data-reflection-text]")).toHaveText("He was there from the start.");
  // Reading the clipboard back needs a permission only Chromium can grant; elsewhere the two buttons are not checked.
  if (browser.browserType().name() === "chromium") {
    await actions.getByRole("button", { name: "Copy" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("The same was in the beginning with God. John 1:2 (KJV)");
    // The translation's full name stands on its own line under the verse.
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\(KJV\)\n\S.{3,}/);
    await page.evaluate(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); });
    await actions.getByRole("button", { name: "Share link" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/bible\?v=KJV&ref=JHN\.1&verse=2$/);
  }
  await actions.getByRole("button", { name: "Close" }).click();
  await expect(actions).toHaveCount(0);
  // The verse shows its highlight, bookmark and reflection in the text.
  await expect(verse(page, 2)).toHaveClass(/bg-accent-sage/);
  await expect(verse(page, 2)).toContainText("Bookmarked");
  await expect(verse(page, 2)).toContainText("Has a note");
  await verse(page, 5).focus();
  await page.keyboard.press("Enter");
  await expect(actions.getByRole("heading", { name: "John 1:5" })).toBeVisible();
  await actions.getByRole("button", { name: "Rose highlight" }).click();
  await expect(actions.getByRole("button", { name: "Rose highlight" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  // The two buttons under each chapter: with no verse chosen they ask for one, which then opens its sheet; the chapter bar sits clear of the dock.
  await page.reload();
  const under = page.locator('[data-reader-verse-buttons="JHN.1"]');
  await under.getByRole("button", { name: "Highlight a verse" }).click();
  await expect(under.getByRole("status")).toHaveText("Tap the verse you want.");
  // A verse runs over lines, so the middle of its box can be a neighbour: tap the middle of its first line.
  const line = await verse(page, 3).evaluate((element) => { element.scrollIntoView({ block: "center" }); const box = element.getClientRects()[0]; return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; });
  await page.mouse.click(line.x, line.y);
  await expect(page.locator("[data-verse-actions]").getByRole("heading", { name: "John 1:3" })).toBeVisible();
  await page.keyboard.press("Escape");
  await under.getByRole("button", { name: "Highlight John 1:3" }).click();
  await expect(page.locator("[data-verse-actions]").getByRole("heading", { name: "John 1:3" })).toBeVisible();
  await page.keyboard.press("Escape");
  await reveal(page);
  const bar = (await page.locator("[data-reader-bar=phone]").boundingBox())!, dock = (await page.locator("[data-app-dock]").boundingBox())!;
  expect(bar.y + bar.height, "chapter bar above the dock").toBeLessThanOrEqual(dock.y);
  // Continuous scrolling adds the next chapter below, and the buttons stay at the end of the chapter they belong to.
  await page.goto("/bible?v=KJV&ref=MAT.5");
  const fifth = page.locator('[data-reader-verse-buttons="MAT.5"]');
  await expect(fifth).toHaveCount(1);
  await fifth.scrollIntoViewIfNeeded();
  await expect(page.locator('[data-chapter="MAT.6"]')).toHaveCount(1);
  await fifth.getByRole("button", { name: "Highlight a verse" }).scrollIntoViewIfNeeded();
  await expect(fifth.getByRole("button", { name: "Add a note" })).toBeInViewport();
  const [buttons, next] = [(await fifth.boundingBox())!, (await page.locator('[data-chapter="MAT.6"]').boundingBox())!];
  expect(buttons.y + buttons.height, "Matthew 5's buttons come before Matthew 6").toBeLessThanOrEqual(next.y + 1);
  await page.goto("/bible?v=KJV&ref=JHN.1");
  await expect(verse(page, 1)).toBeVisible();

  // Fonts and settings: text size, line spacing, font, continuous scrolling, reading themes, All settings.
  await reveal(page); await page.locator("[data-reader-more]:visible").click();
  await expect(page.getByRole("menuitem", { name: "Saved verses" })).toHaveCount(0);
 
  const sheet = page.locator("[data-reader-settings]:visible");
  await expect(sheet.getByRole("heading", { name: "Fonts & settings" })).toBeVisible();
  const size = () => page.locator("[data-reader-text]:visible").evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(await size()).toBe(20);
  await sheet.getByRole("button", { name: "Larger text" }).click();
  await expect.poll(size).toBe(22);
  await sheet.getByRole("button", { name: "Smaller text" }).click();
  await sheet.getByRole("button", { name: "Smaller text" }).click();
  await expect.poll(size).toBe(18);
  await sheet.getByRole("radio", { name: "Roomy" }).click();
  await expect.poll(() => page.locator("[data-reader-text]:visible").evaluate((element) => getComputedStyle(element).lineHeight)).toBe("36px");
  await sheet.getByRole("radio", { name: "Literata" }).click();
  await expect(page.locator("[data-bible-reader]")).toHaveAttribute("data-reading-font", "literata");
  await expect(sheet.getByRole("link", { name: "All settings" })).toHaveAttribute("href", "/account/preferences");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "settings sheet", 390, mode, { scope: "[data-reader-settings]" }); await shot(page, `settings-sheet-390-${mode}`); }
  await scheme(page, "light");
  const swatches = sheet.locator("[data-reading-swatch]");
  await expect(swatches).toHaveCount(8);
  // One row of page colours, each a full tap target.
  const boxes = await Promise.all((await swatches.all()).map(async (swatch) => (await swatch.boundingBox())!));
  expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
  for (const box of boxes) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  const colours: Record<string, string> = { white: "rgb(255, 255, 255)", cream: "rgb(248, 243, 234)", grey: "rgb(236, 238, 239)", sepia: "rgb(244, 234, 213)", dark: "rgb(43, 45, 47)", navy: "rgb(28, 42, 62)", black: "rgb(0, 0, 0)" };
  for (const [theme, colour] of Object.entries(colours)) {
    await sheet.locator(`[data-reading-swatch="${theme}"]`).click();
    await expect.poll(() => pageColor(page)).toBe(colour);
  }
  await sheet.locator('[data-reading-swatch="sepia"]').click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  for (const theme of ["sepia", "dark", "navy"] as const) {
    if (theme !== "sepia") { await reveal(page); await page.locator("[data-reader-more]:visible").click(); await sheet.locator(`[data-reading-swatch="${theme}"]`).click(); await page.keyboard.press("Escape"); await expect(sheet).toHaveCount(0); }
    await check(page, `reader ${theme}`, 390, "light");
    await shot(page, `reader-390-${theme}`);
  }
  // Settings stay after a reload (the fixture keeps them on the device).
  await page.reload();
  await expect.poll(() => pageColor(page)).toBe(colours.navy);
  await expect.poll(size).toBe(18);
  await reveal(page); await page.locator("[data-reader-more]:visible").click();
  await sheet.locator('[data-reading-swatch="app"]').click();
  await sheet.getByRole("radio", { name: "Comfortable" }).click();
  await sheet.getByRole("radio", { name: "Geist Serif" }).click();
  await sheet.getByRole("button", { name: "Larger text" }).click();
  // Continuous scrolling off: the arrows and a swipe change chapter.
  await sheet.getByRole("switch", { name: "Continuous scrolling" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-reader-pill="bookmarks"]:visible')).toHaveAttribute("href", "/account/bible/saved");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "reader", 390, mode); await shot(page, `reader-390-${mode}`); await immersive(page, 390, mode); }
  await scheme(page, "light");
  await page.locator('[data-reader-bar=phone] [data-reader-step="next"]:visible').click();
  await expect(page).toHaveURL(/ref=JHN\.2/);
  await expect(verse(page, 1)).toContainText("a marriage in Cana of Galilee");
  await expect(page.locator("[data-reader-bar=phone] [data-reader-chapter]:visible")).toHaveText("John 2");
  await page.locator('[data-reader-bar=phone] [data-reader-step="previous"]:visible').click();
  await expect(page).toHaveURL(/ref=JHN\.1/);
  await expect(verse(page, 14)).toBeVisible();

  // Book and chapter picker: books list, then the chapter grid; a typed reference opens directly.
  await page.locator("[data-reader-bar=phone] [data-reader-chapter]:visible").click();
  await expect(page).toHaveURL(/\/bible\/books\?/);
  const picker = page.locator("[data-book-picker]");
  await expect(picker.locator("[data-book]")).toHaveCount(66);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "books", 390, mode); await shot(page, `books-390-${mode}`); }
  await scheme(page, "light");
  await picker.getByRole("combobox", { name: "Search books or go to a verse" }).fill("psa");
  await expect(picker.locator("[data-book]")).toHaveCount(1);
  await picker.locator('[data-book="PSA"]').click();
  await expect(picker.locator("[data-chapter-grid] a")).toHaveCount(150);
  await check(page, "chapters", 390, "light");
  await shot(page, "chapters-390-light");
  await picker.getByRole("link", { name: "Psalm 23", exact: true }).click();
  await expect(page).toHaveURL(/ref=PSA\.23/);
  await expect(verse(page, 6)).toContainText("goodness and mercy");
  await expect(page.locator("[data-section-heading]").first()).toHaveText("A Psalm of David.");
  expect(await page.locator("[data-section-heading]").first().evaluate((element) => getComputedStyle(element).fontStyle)).toBe("italic");
  await shot(page, "reader-psalm-390-light");
  await page.locator("[data-reader-bar=phone] [data-reader-chapter]:visible").click();
  await picker.getByRole("combobox").fill("John 1:5");
  await picker.locator("[data-go-reference]").click();
  await expect(page).toHaveURL(/ref=JHN\.1&verse=5/);
  await expect(verse(page, 5)).toBeInViewport();

  // Versions and Languages: a Language row, the versions as short name over full name, no badges.
  await reveal(page); await page.locator("[data-reader-version]:visible").click();
  await expect(page).toHaveURL(/\/bible\/versions\?/);
  const versions = page.locator("[data-version-picker] [data-version]");
  await expect(versions).toHaveCount(1);
  await expect(versions.nth(0)).toContainText("KJV");
  await expect(versions.nth(0)).toContainText("King James Version");
  await expect(page.locator('[data-version="KJV"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator("[data-language-row]")).toContainText("English");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "versions", 390, mode); await shot(page, `versions-390-${mode}`); }
  await scheme(page, "light");
  await page.locator("[data-language-row]").click();
  await expect(page.getByRole("tab", { name: "Suggested" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-language="en"]').first()).toContainText("English (1)");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "languages", 390, mode); await shot(page, `languages-390-${mode}`); }
  await scheme(page, "light");
  await page.getByRole("tab", { name: "All" }).click();
  await page.locator('[data-language="en"]').last().click();
  await expect(page).toHaveURL(/\/bible\/versions\?.*lang=en/);
  await page.locator('[data-version="KJV"]').click();
  await expect(page).toHaveURL(/\/bible\?v=KJV&ref=JHN\.1/);
  await expect(page.locator("[data-reader-version]:visible")).toHaveText("KJV");
  // A version that is not published has no text, and says so.
  await page.goto("/bible?v=WEB&ref=JHN.1");
  await expect(page.getByRole("heading", { name: "John 1 isn't available in WEB yet" })).toBeVisible();
  await check(page, "reader unavailable", 390, "light");
  // Without a connection the reader says so and tries again.
  await page.route("**/api/bible/chapter?**", (route) => route.abort("internetdisconnected"));
  await page.goto("/bible?v=KJV&ref=JHN.1");
  await expect(page.getByRole("heading", { name: "Couldn't load the Bible" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "reader offline", 390, mode); await shot(page, `reader-offline-390-${mode}`); }
  await scheme(page, "light");
  await page.unroute("**/api/bible/chapter?**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(verse(page, 14)).toBeVisible();

  // Search: words in the version, snippets with the words marked, a result opens the verse.
  await reveal(page); await page.locator("[data-reader-search]:visible").click();
  await expect(page).toHaveURL(/\/bible\/search\?v=KJV/);
  const search = page.getByRole("searchbox", { name: "Search words or a reference" });
  await search.fill("light");
  await expect(page.locator("[data-bible-search] [data-verse-row]")).toHaveCount(20);
  await expect(page.locator("[data-bible-search] [role=status]")).toHaveText(/^\d{3} verses$/);
  await page.getByRole("button", { name: "Show more" }).click();
  await expect(page.locator("[data-bible-search] [data-verse-row]")).toHaveCount(40);
  await expect(page.locator("[data-bible-search] mark").first()).toHaveText("light");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "search", 390, mode); await shot(page, `search-390-${mode}`); }
  await scheme(page, "light");
  await search.fill("zebra");
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await search.fill("shepherd want");
  await page.locator("[data-bible-search] [data-verse-row] a").first().click();
  await expect(page).toHaveURL(/ref=PSA\.23&verse=1/);
  await expect(verse(page, 1)).toBeVisible();

  // Saved verses (Bible > Bookmarks): search and the kind chips.
  await page.goto("/account/bible/saved");
  await expect(page.getByRole("heading", { level: 1, name: "Saved verses" })).toBeVisible();
  const rows = page.locator("[data-saved-verses] [data-verse-row]");
  await expect(rows).toHaveCount(4);
  // Nothing sits beside the search here, so it reaches the right edge.
  const field = (await page.locator("[data-saved-verses] [data-slot=input-group]:visible").boundingBox())!;
  expect(390 - (field.x + field.width), "search fills the row").toBeLessThanOrEqual(18);
  await openPageMenu(page);
  await expect(phonePicker(page).locator("[aria-current=page]").filter({ hasText: "Bookmarks" })).toBeVisible();
  await closePageMenu(page);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "saved", 390, mode); await shot(page, `saved-390-${mode}`); }
  await scheme(page, "light");
  await page.getByRole("button", { name: "Highlights" }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Notes" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("He was there from the start.");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search saved verses" }).fill("darkness");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("John 1:5");
  await page.getByRole("searchbox", { name: "Search saved verses" }).fill("nothing like this");
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search saved verses" }).fill("");
  await rows.filter({ hasText: "John 1:5" }).getByRole("link").click();
  await expect(page).toHaveURL(/\/bible\?v=KJV&ref=JHN\.1&verse=5/);
  const state = await page.context().storageState();
  await page.context().close();

  // 360px: reader, settings and saved verses still fit.
  page = await phone(browser, 360, state);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/bible?v=KJV&ref=JHN.1");
  await expect(verse(page, 14)).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "reader", 360, mode); await shot(page, `reader-360-${mode}`); await immersive(page, 360, mode); }
  // 320px, the narrowest phone: the top row still fits without overlapping.
  await page.setViewportSize({ width: 320, height: 700 });
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.evaluate(() => window.scrollTo(0, 0)); await rowFits(page, 320, mode); await check(page, "reader", 320, mode); await shot(page, `reader-320-${mode}`); }
  await page.setViewportSize({ width: 360, height: 844 });
  await reveal(page); await page.locator("[data-reader-more]:visible").click();
  await check(page, "settings sheet", 360, "dark", { scope: "[data-reader-settings]" });
  await shot(page, "settings-sheet-360-dark");
  await page.keyboard.press("Escape");
  await scheme(page, "light");
  for (const [path, ready] of [["/account/bible/saved", "[data-saved-verses] [data-verse-row]"], ["/bible/search?v=KJV&q=word", "[data-bible-search] [data-verse-row]"],
    ["/bible/books?v=KJV", "[data-book]"], ["/bible/versions?v=KJV", "[data-version]"]]) {
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    await check(page, path, 360, "light");
  }
  await page.context().close();

  // A new person: the empty Saved verses state.
  page = await phone(browser, 390);
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  await page.goto("/account/bible/saved");
  await expect(page.getByRole("heading", { name: "No saved verses yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the reader" })).toHaveAttribute("href", "/bible");
  await check(page, "saved empty", 390, "light");
  await shot(page, "saved-empty-390-light");
  await page.context().close();

  // Desktop 1440: the free app's rail with Bible current, the text in a centred readable column, no phone dock.
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce", storageState: state });
  page = await desktop.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/bible?v=KJV&ref=JHN.1");
  await expect(verse(page, 14)).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  const column = await page.locator("[data-reader-text]:visible").boundingBox();
  expect(column!.width).toBeLessThanOrEqual(641);
  await expect(page.locator('[data-reader-bar="desktop"] [data-reader-chapter]:visible')).toHaveText("John 1");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await check(page, "reader desktop", 1440, mode); await shot(page, `reader-1440-${mode}`); }
  await scheme(page, "light");
  await page.goto("/account/bible/saved");
  await expect(page.locator("[data-saved-verses] [data-verse-row]")).toHaveCount(4);
  await check(page, "saved desktop", 1440, "light");
  await shot(page, "saved-1440-light");
  await page.goto("/bible/books?v=KJV&ref=JHN.1");
  await expect(page.locator("[data-book-picker] [data-book]")).toHaveCount(66);
  await check(page, "books desktop", 1440, "light");
  await shot(page, "books-1440-light");
  await desktop.close();

  expect(errors).toEqual([]);
});

test("a short chapter stays the one being read while the next is loaded below it", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phone(browser, 390);
  const pill = page.locator("[data-reader-bar=phone] [data-reader-chapter]:visible");
  const loaded = (ref: string) => page.locator(`[data-chapter="${ref}"]`);
  for (const [short, next] of [[117, 118], [134, 135]]) {
    await page.goto(`/bible?v=KJV&ref=PSA.${short}`);
    await expect(loaded(`PSA.${next}`)).toBeAttached();
    await page.waitForTimeout(1500);
    await expect(pill).toHaveText(`Psalm ${short}`);
    // Leaving and coming back opens the same chapter: nothing moved the saved place.
    await page.goto("/bible");
    await expect(loaded(`PSA.${next}`)).toBeAttached();
    await page.waitForTimeout(1500);
    await expect(pill).toHaveText(`Psalm ${short}`);
    // Scrolling on to the next chapter does move the place.
    await loaded(`PSA.${next}`).evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 20));
    await expect(pill).toHaveText(`Psalm ${next}`);
    await page.goto("/bible");
    await expect(pill).toHaveText(`Psalm ${next}`);
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.context().close();
});
