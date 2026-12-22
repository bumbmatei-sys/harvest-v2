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
  const gap = drawn && lead && titles[0] ? Math.round(head!.getBoundingClientRect().top - 16 - titles[0].getBoundingClientRect().bottom) : 0;
  return { curves: own + (drawn ? 1 : 0), gap, banded: drawn };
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
  for (const url of [`${root}/crm/people`, `${root}/crm/companies`, `${root}/crm/tasks`, `${root}/events`, `${root}/docs`, `${root}/files`, `${root}/communities`, `${root}/crm/forms`,
    "/account/notes", "/account/prayer", "/account/saved", "/account/churches", "/account/calendar", "/account/connect", "/discover", "/account/communities"]) {
    const response = await page.goto(url);
    if (!response?.ok()) continue;
    await page.waitForLoadState("networkidle");
    await settleForAxe(page);
    const state = await measure(page);
    seen.push(`${url.replace(root, "")} curves=${state.curves} gap=${state.gap} band=${state.banded}`);
    if (state.curves !== 1 || state.gap > 0) failures.push(seen.at(-1)!);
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
  console.log(`SEEN\n${seen.join("\n")}`);
  expect(failures).toEqual([]);
});
