import type { CDPSession } from "@playwright/test";
import { expect as baseExpect, test, type Page } from "./helpers/test";

// The Bible's bottom bar and chapter pill (founder, 22 Dec 2026), with real touch flings: scrolling down hides the bar once and it stays hidden,
// also at the end; a bounce does not show it; a clear scroll up and the top of the page do; the pill never overlaps the dock.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ hasTouch: true, isMobile: true });

async function drag(cdp: CDPSession, dy: number) {
  const x = 195, from = dy < 0 ? 600 : 250;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + dy * step / 6 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** Momentum is over: no scroll event for half a second (a fling can start a moment after the finger lifts, so comparing two positions is not enough). */
const still = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  let timer = window.setTimeout(finish, 500);
  function moved() { window.clearTimeout(timer); timer = window.setTimeout(finish, 500); }
  function finish() { window.removeEventListener("scroll", moved, true); done(); }
  window.addEventListener("scroll", moved, true);
}));
const gap = async (page: Page) => (await page.locator("[data-phone-dock]").boundingBox())!.y - await page.locator("[data-reader-bar=phone]").boundingBox().then((box) => box!.y + box!.height);

for (const width of [390, 320]) {
  test(`fast flings hide the bar once, and the chapter pill never overlaps the dock at ${width}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 640 });
    // The last chapter of the Bible: nothing loads below it, so the page has an end to fling into.
    await page.goto("/bible?ref=REV.22");
    await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeVisible();
    await still(page);
    const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
    expect(Math.round(await gap(page))).toBe(8);
    await page.evaluate(() => {
      const seen: string[] = []; (window as unknown as { chrome: string[] }).chrome = seen;
      new MutationObserver(() => seen.push(document.documentElement.hasAttribute("data-chrome-hidden") ? "hide" : "show")).observe(document.documentElement, { attributes: true, attributeFilter: ["data-chrome-hidden"] });
    });
    const changes = () => page.evaluate(() => (window as unknown as { chrome: string[] }).chrome.splice(0));

    for (let fling = 0; fling < 8; fling++) await drag(cdp, -420);
    await still(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThanOrEqual(1);
    await expect(html).toHaveAttribute("data-chrome-hidden", "");
    expect(await changes()).toEqual(["hide"]);
    // Hidden, the pill rests just above the screen's bottom edge, clear of where the dock went.
    expect(Math.round(await gap(page))).toBeGreaterThanOrEqual(8);
    const pill = (await page.locator("[data-reader-bar=phone]").boundingBox())!;
    expect(Math.round(page.viewportSize()!.height - pill.y - pill.height)).toBe(12);
    const clear = async () => {
      const verse = (await page.locator("[data-reader-text] [data-verse]").last().boundingBox())!, control = (await page.locator("[data-reader-bar=phone]").boundingBox())!;
      expect(verse.y + verse.height).toBeLessThanOrEqual(control.y);
    };
    await clear();
    // Pushing past the end bounces; that is not scrolling up.
    await drag(cdp, -300);
    await still(page);
    expect(await changes()).toEqual([]);
    // A small waver is not a scroll up either; a clear one is.
    await page.evaluate(() => window.scrollBy(0, -12));
    await still(page);
    expect(await changes()).toEqual([]);
    await page.evaluate(() => window.scrollBy(0, -60));
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await still(page);
    expect(Math.round(await gap(page))).toBe(8);
    await page.screenshot({ path: `audit-shots/bible-bar-${width}-light.png` });
    // Back at the end with the bar shown (a sheet opened and closed there): still nothing is covered.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    // A verse runs over several lines, so a tap at the middle of its box can land on a neighbour.
    await page.locator("[data-reader-text] [data-verse]").last().dispatchEvent("click");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await still(page);
    await clear();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
  });
}

test("coming back to a scrolled chapter, or opening a verse, shows the bar until someone scrolls", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
  const shownThenHides = async (scrolled = true) => {
    await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeAttached();
    if (scrolled) await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    // Then scrolling works as ever (up a little first: a verse near the end can open the page at its end).
    await drag(cdp, 300);
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await drag(cdp, -300);
    await expect(html).toHaveAttribute("data-chrome-hidden", "");
  };

  await page.goto("/bible");
  await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeVisible();
  await still(page);
  await drag(cdp, -420);
  await drag(cdp, -420);
  await expect(html).toHaveAttribute("data-chrome-hidden", "");
  await still(page);
  await drag(cdp, 200);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
  await still(page);
  await page.waitForFunction(() => Object.keys(document.querySelector('a[href="/bible/plans"]') ?? {}).some((key) => key.startsWith("__reactProps")));
  await page.locator('a[href="/bible/plans"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/bible\/plans/);
  await still(page);
  // The place as it was noted: a chapter and how far into it. The flings can end just after a chapter's start, where the right place is near the top.
  const saved = async () => page.evaluate(() => (JSON.parse(sessionStorage.getItem("hv:view:bible-place") ?? "[]") as [string, { chapter: string; offset: number }][]).find(([address]) => address === "/bible")?.[1] ?? null);
  const left = (await saved())!;
  expect(left).not.toBeNull();
  await page.goBack();
  // The saved chapter is there again, as far into it as it was left (no higher than the page's own top allows).
  await expect.poll(() => page.evaluate(({ chapter, offset }) => {
    const section = document.querySelector(`[data-chapter="${chapter}"]`);
    if (!section) return null;
    const top = section.getBoundingClientRect().top;
    return Math.round(Math.abs(top - Math.min(-offset, top + window.scrollY)));
  }, left)).toBeLessThanOrEqual(2);
  await still(page);
  await shownThenHides(false);

  await page.goto("/bible?ref=JHN.1&verse=14");
  await shownThenHides();

  // The verse sheet: after it closes, a slow scroll up shows the bar once and it stays.
  await still(page);
  const verse = await page.evaluate(() => [...document.querySelectorAll('[data-reader-text] [data-verse]')].find((node) => { const box = node.getBoundingClientRect(); return box.top > 200 && box.top < 500; })!.getAttribute("data-verse"));
  await page.locator(`[data-reader-text] [data-verse="${verse}"]`).first().tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await still(page);
  await page.evaluate(() => {
    const seen: string[] = []; (window as unknown as { chrome: string[] }).chrome = seen;
    new MutationObserver(() => seen.push(document.documentElement.hasAttribute("data-chrome-hidden") ? "hide" : "show")).observe(document.documentElement, { attributes: true, attributeFilter: ["data-chrome-hidden"] });
  });
  for (let i = 0; i < 6; i++) { await drag(cdp, 40); await still(page); }
  expect(await page.evaluate(() => (window as unknown as { chrome: string[] }).chrome)).toEqual([]);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
});

test("a short chapter keeps the bar while the next one loads below it", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await page.goto("/bible?ref=PSA.117");
    await expect(page.locator('[data-reader-text] [data-verse="2"]').first()).toBeVisible();
    // The next chapter arrives by itself; that is not a person scrolling.
    await expect(page.locator('[data-chapter="PSA.118"]')).toBeAttached();
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await expect(page.locator("[data-phone-tabs]")).toBeInViewport();
    await page.screenshot({ path: `audit-shots/bible-bar-short-${mode}.png` });
    await drag(cdp, -420);
    await expect(html).toHaveAttribute("data-chrome-hidden", "");
    await still(page);
    await drag(cdp, 200);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
  }
});

test("a verse near a chapter's end keeps the bar, and reading on is never thrown back to it", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
  const top = () => page.evaluate(() => Math.round(scrollY));
  for (const [ref, verse, next] of [["JHN.1", 51, "JHN.2"], ["PSA.23", 6, "PSA.24"]] as const) {
    await page.goto(`/bible?ref=${ref}&verse=${verse}`);
    await expect(page.locator(`[data-chapter="${next}"]`)).toBeAttached();
    await page.waitForTimeout(1500);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
  }
  await page.goto("/bible?ref=JHN.1&verse=14");
  await expect(page.locator('[data-chapter="JHN.1"]')).toBeAttached();
  await still(page);
  const chapters = () => page.locator("[data-chapter]").count();
  const before = await chapters();
  await page.evaluate(() => {
    const seen: string[] = []; (window as unknown as { chrome: string[] }).chrome = seen;
    new MutationObserver(() => seen.push(document.documentElement.hasAttribute("data-chrome-hidden") ? "hide" : "show")).observe(document.documentElement, { attributes: true, attributeFilter: ["data-chrome-hidden"] });
  });
  let last = await top();
  for (let fling = 0; fling < 20 && (await chapters()) < before + 2; fling++) {
    await drag(cdp, -420);
    await still(page);
    expect(await top(), `fling ${fling}`).toBeGreaterThan(last);
    last = await top();
  }
  expect(await chapters()).toBeGreaterThanOrEqual(before + 2);
  await page.waitForTimeout(1500);
  expect(await top()).toBeGreaterThanOrEqual(last);
  // Chapters loading under a fast reader make no flicker.
  expect(await page.evaluate(() => (window as unknown as { chrome: string[] }).chrome)).toEqual(["hide"]);
});

test("Back returns to the place where the person was reading", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
  const top = () => page.evaluate(() => Math.round(scrollY));
  const verse = (chapter: string, number: number) => page.locator(`[data-chapter="${chapter}"] [data-verse="${number}"]`);
  const click = async (selector: string) => {
    await page.waitForFunction((at) => Object.keys(document.querySelector(at) ?? {}).some((key) => key.startsWith("__reactProps")), selector);
    await page.locator(selector).filter({ visible: true }).first().click();
  };

  // Read on, leave the reader, come back.
  await page.goto("/bible?ref=JHN.1");
  await expect(verse("JHN.1", 1)).toBeVisible();
  await still(page);
  // Fling until the page has really moved well down (a fling can carry less far on a busy machine), rather than counting flings.
  await expect.poll(async () => { await drag(cdp, -420); await still(page); return top(); }, { timeout: 30_000 }).toBeGreaterThan(2500);
  await drag(cdp, 200);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
  await still(page);
  const left = await top();
  expect(left).toBeGreaterThan(500);
  await click('a[href="/bible/plans"]');
  await expect(page).toHaveURL(/\/bible\/plans$/);
  await page.goBack();
  await expect.poll(async () => Math.abs((await top()) - left)).toBeLessThanOrEqual(4);
  await still(page);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");

  // A verse link, on to the next chapter, Back: the verse is there again. And a second time, so the link is not "used up".
  await page.goto("/bible?ref=JHN.1&verse=14");
  await expect(verse("JHN.1", 14)).toBeInViewport();
  await still(page);
  for (let round = 0; round < 2; round++) {
    await click('[data-reader-step="next"]');
    await expect(page).toHaveURL(/ref=JHN\.2/);
    await expect(verse("JHN.2", 1)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/ref=JHN\.1&verse=14/);
    await expect(verse("JHN.1", 14)).toBeInViewport();
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
  }
});

test("Next right after Back opens the next chapter at its start, not where it was left earlier", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  const next = async () => {
    await page.waitForFunction(() => Object.keys(document.querySelector('[data-reader-step="next"]') ?? {}).some((key) => key.startsWith("__reactProps")));
    await page.locator('[data-reader-step="next"]').filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/ref=JHN\.2/);
  };
  await page.goto("/bible?ref=JHN.1");
  await expect(page.locator('[data-chapter="JHN.1"]')).toBeAttached();
  await next();
  await expect(page.locator('[data-chapter="JHN.2"] [data-verse="1"]')).toBeInViewport();
  await still(page);
  for (let fling = 0; fling < 2; fling++) await drag(cdp, -420);
  await still(page);
  await page.goBack();
  await expect(page).toHaveURL(/ref=JHN\.1/);
  await next();
  await expect(page.locator('[data-chapter="JHN.2"] [data-verse="1"]')).toBeInViewport();
});

test("the reader works where storage is blocked", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }));
  await page.goto("/bible?ref=JHN.1");
  await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeVisible();
});

test("the browser's own icon request is answered", async ({ request }) => {
  const icon = await request.get("/favicon.ico", { maxRedirects: 0 });
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image");
});
