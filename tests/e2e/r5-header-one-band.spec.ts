import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// A list's title row and search are one header band (founder, 22 Dec 2026): one curve, under the search, and no gap between them.
// Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the curved header ships with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

/** How many curves are drawn, how much page colour shows between the title header and the search band, and how far below the band the content starts. */
const measure = (page: Page) => page.evaluate(() => {
  const shown = (el: Element) => el.getClientRects().length > 0;
  const titles = [...document.querySelectorAll<HTMLElement>(".phone-header-curve")].filter(shown);
  const own = titles.filter((el) => getComputedStyle(el, "::after").content !== "none").length;
  const head = [...document.querySelectorAll<HTMLElement>("[data-phone-list-head]")].find(shown);
  const band = head ? getComputedStyle(head, "::before") : null;
  const drawn = band !== null && band.content !== "none" && band.maskImage.includes("radial-gradient");
  const lead = head?.querySelector<HTMLElement>('[data-phone-slot="lead"]');
  // The band reaches 16px above the list head's box (not above the search: a 44px field centres half a pixel low beside a 45px button).
  // Connect's Chats / Communities row (`data-phone-views`, founder 23 Dec) is part of the band, between the title and the search, until it scrolls away.
  const views = [...document.querySelectorAll<HTMLElement>("[data-phone-views]")].find(shown)?.getBoundingClientRect();
  const under = titles[0]?.getBoundingClientRect().bottom ?? 0, row = views && views.bottom > under ? views : undefined;
  const gap = drawn && lead && titles[0] ? Math.round(Math.max(head!.getBoundingClientRect().top - 16 - (row?.bottom ?? under), row ? row.top - under : -Infinity)) : 0;
  // A count line that shows never sits on the band.
  const band_end = drawn && head ? Math.max(...[...head.querySelectorAll<HTMLElement>('[data-phone-slot="lead"], [data-phone-slot="actions"]')].map((el) => el.getBoundingClientRect().bottom)) + 16 : 0;
  const onBand = drawn ? [...document.querySelectorAll<HTMLElement>("[data-phone-count]")].filter((el) => shown(el) && el.getBoundingClientRect().width > 1 && getComputedStyle(el).clipPath === "none" && el.getBoundingClientRect().top < band_end).map((el) => el.textContent) : [];
  return { curves: own + (drawn ? 1 : 0), gap, banded: drawn, onBand };
});

test("Header band: lists draw one curve and nothing between the title and the search", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  for (const name of ["Daniel Grant", "Ruth Lane"]) await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name } });
  const failures: string[] = [], seen: string[] = [];
  for (const url of [`${root}/crm/people`, `${root}/crm/companies`, `${root}/crm/tasks`, `${root}/events`, `${root}/docs`, `${root}/files`, `${root}/communities`, `${root}/crm/forms`, `${root}/courses`, `${root}/products`, "/account/serving",
    "/account/notes", "/account/prayer", "/account/saved", "/account/churches", "/account/calendar", "/account/connect", "/discover", "/account/communities"]) {
    const response = await page.goto(url);
    expect(response?.ok(), url).toBe(true);
    await page.waitForLoadState("networkidle").catch((error: Error) => { throw new Error(`${url} never went quiet: ${error.message}`); });
    await settleForAxe(page);
    const state = await measure(page);
    seen.push(`${url.replace(root, "")} curves=${state.curves} gap=${state.gap} band=${state.banded}`);
    if (state.curves !== 1 || state.gap > 0 || state.onBand.length) failures.push(`${seen.at(-1)!} count on the band: ${state.onBand.join(",")}`);
    const name = url.split("/").pop()!;
    for (const value of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
      await page.evaluate((next) => { const html = document.documentElement; html.dataset.theme = next; html.classList.toggle("dark", next === "dark"); }, value);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/band-${name}-390-${value}.png`, caret: "initial" });
    }
    // Scrolled, it is still one piece.
    await page.evaluate(() => { const main = document.querySelector("#main-content")!; const filler = document.createElement("div"); filler.style.height = "900px";
      (document.querySelector("[data-phone-list-head]") ?? main).appendChild(filler); window.scrollTo(0, 200); main.scrollTo(0, 200); });
    await page.waitForTimeout(100);
    const scrolled = await measure(page);
    if (scrolled.curves !== 1 || scrolled.gap > 0) failures.push(`${url.replace(root, "")} scrolled curves=${scrolled.curves} gap=${scrolled.gap}`);
    await page.screenshot({ path: `${dir}/band-${name}-scrolled-390-dark.png`, caret: "initial" });
  }
  expect(failures).toEqual([]);
});

test("Header band: chips without a search stay at the top, the header catches taps, and a pinned search lasts to the last row", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 640 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api/workspaces/${tenant}`;
  for (let n = 1; n <= 30; n++) {
    expect((await page.request.post(`${api}/contacts`, { headers, data: { name: `Person Example ${n}` } })).ok()).toBe(true);
    expect((await page.request.post(`${api}/crm/tasks`, { headers, data: { title: `Task ${n}`, assigneeUserId: null } })).ok()).toBe(true);
  }
  // Chips and no search: the chips open the page, not the bottom of it.
  await page.goto(`${root}/store/access`);
  // The Store's page chips are drawn for wide screens only; a phone's first chips are this screen's own.
  const chips = page.locator("[data-store-access] [data-chip]").filter({ visible: true });
  await expect(chips).toHaveText(["All", "Communities", "Courses", "Resources"]);
  expect((await chips.first().boundingBox())!.y).toBeLessThan(140);

  // An empty spot of the header, with a row scrolled under it, opens nothing.
  await page.goto(`${root}/crm/people`);
  await page.locator("[data-phone-rows] a").first().waitFor();
  await page.locator("#main-content").evaluate((el) => el.scrollTo(0, 300));
  // A streamed page can hold a hidden copy of the form for a moment; wait for the one the person sees.
  await expect(page.locator('[data-phone-list-head] [data-phone-slot="lead"]')).toHaveCount(1);
  const search = (await page.locator('[data-phone-list-head] [data-phone-slot="lead"]').boundingBox())!;
  for (const y of [search.y - 6, search.y + search.height + 8]) {
    expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("a[href], [data-phone-rows] li") === null, [200, y]), `tap at ${y}`).toBe(true);
  }

  // A long list: the search is still under the title at the very end.
  for (const url of [`${root}/crm/tasks?assignee=any`, `${root}/crm/people`]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const lead = page.locator('[data-phone-list-head] [data-phone-slot="lead"]');
    await expect(lead).toHaveCount(1);
    const before = (await lead.boundingBox())!.y;
    await page.locator("#main-content").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.waitForTimeout(200);
    expect(Math.abs(Math.round((await lead.boundingBox())!.y - before)), url).toBe(0);
  }

  // Every list keeps what it shows inside its header box, so none can push its search away.
  for (const url of [`${root}/crm/people`, `${root}/crm/tasks?assignee=any`, `${root}/crm/deals`, `${root}/events`, `${root}/docs`, `${root}/files`, `${root}/communities`, `${root}/crm/forms`]) {
    const response = await page.goto(url);
    if (response?.status() === 404 && url.endsWith("/crm/deals")) continue;
    expect(response?.ok(), url).toBe(true);
    await page.waitForLoadState("networkidle");
    const below = await page.evaluate(() => {
      const head = document.querySelector("[data-phone-list-head]:has([data-phone-slot=\"lead\"])");
      const content = document.querySelector("#main-content [data-shell-content]");
      if (!head || !content) return 0;
      const end = head.getBoundingClientRect().bottom;
      return [...content.querySelectorAll<HTMLElement>("li, tr, [data-slot=card]")].filter((el) => !head.contains(el) && el.getClientRects().length > 0 && el.getBoundingClientRect().top >= end - 1).length;
    });
    expect(below, url).toBe(0);
  }
});
