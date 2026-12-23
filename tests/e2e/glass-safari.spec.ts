import { mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// The path an iPhone takes (founder's own phone). No WebKit browser runs here, so an iPhone's user agent forces the library onto its non-Chromium path
// (it chooses by user agent): frost and lit rim only. This checks that path in Chromium; a check on a real iPhone is still open (docs/ui-sources/glass.md).
const expect = base.configure({ timeout: 30_000 });
const dir = process.env.R4_SHOTS ?? "audit-shots";
const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
test.use({ userAgent: iPhone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

const offset = (page: Page, row: string, item: string) => page.locator(row).filter({ visible: true }).first().evaluate((node, selector) => {
  const glass = node.querySelector<HTMLElement>(":scope > [data-glass-selection]"), chosen = node.querySelector<HTMLElement>(selector as string);
  if (!glass || glass.hidden || !chosen) return 999;
  const a = glass.getBoundingClientRect(), b = chosen.getBoundingClientRect();
  return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2));
}, item);
/** What Safari would have to redraw on every scroll: a filter that points at an SVG, or a canvas, anywhere in the glass. */
const heavy = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-glass-selection], [data-glass-rim]")].flatMap((root) => [root, ...root.querySelectorAll<HTMLElement>("*")]).flatMap((node) => {
  if (node.tagName === "CANVAS") return ["canvas"];
  return ["", "::before", "::after"].flatMap((pseudo) => {
    const style = getComputedStyle(node, pseudo);
    return [style.filter, style.backdropFilter].filter((value) => value?.includes("url(")).map((value) => `${node.className}${pseudo}: ${value}`);
  });
}));

test("on an iPhone's path the glass frosts, glides on the bar and switchers, stays readable and draws nothing heavy", async ({ page }) => {
  test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
  test.setTimeout(400_000);
  await mkdir(dir, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  expect(await page.evaluate(() => navigator.userAgent)).toContain("iPhone");
  const bar = "[data-phone-tabs]";
  await expect.poll(() => offset(page, bar, "[data-dock-chosen]"), { timeout: 60_000 }).toBeLessThan(1.5);
  expect(await heavy(page)).toEqual([]);
  const frost = await page.locator("[data-glass-selection] .lg-glass").first().evaluate((node) => getComputedStyle(node).backdropFilter);
  expect(frost).toContain("blur(");
  for (const mode of ["light", "dark"] as const) {
    await page.goto(`/workspaces/${tenant}/home`);
    await page.evaluate((scheme) => { const root = document.documentElement; root.dataset.theme = scheme; root.classList.toggle("dark", scheme === "dark"); }, mode);
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]"), { timeout: 60_000 }).toBeLessThan(1.5);
    await page.screenshot({ path: `${dir}/safari-home-${mode}-390.png` });
    await page.locator("[data-phone-tabs] a").nth(2).tap();
    for (let frame = 0; frame < 8; frame++) await page.screenshot({ path: `${dir}/safari-clip-${mode}-${frame}.png` });
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]")).toBeLessThan(1.5);
    await settleForAxe(page);
    expect.soft((await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze()).violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))), mode).toEqual([]);
    expect(await heavy(page)).toEqual([]);
    await page.screenshot({ path: `${dir}/safari-people-${mode}-390.png` });
  }
  await page.goto(`/workspaces/${tenant}/events`);
  const chips = 'nav:has(> [data-chip])', on = '[aria-pressed="true"], [aria-current="page"]';
  await expect.poll(() => offset(page, chips, on), { timeout: 60_000 }).toBeLessThan(1.5);
  await page.locator(chips).filter({ visible: true }).first().locator("[data-chip]").nth(1).tap();
  await expect.poll(() => offset(page, chips, on)).toBeLessThan(1.5);
  // The built CSS carries the prefix Safari needs wherever it blurs what is behind.
  if (process.env.E2E_SERVER === "production") {
    const folder = join(process.cwd(), ".next/e2e/static");
    const css = (await Promise.all((await readdir(folder, { recursive: true })).filter((file) => file.endsWith(".css")).map((file) => readFile(join(folder, file), "utf8")))).join("\n");
    expect(css).toContain("backdrop-filter");
    const bare = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, , body]) => /(?:^|;)backdrop-filter:/.test(body) && !body.includes("-webkit-backdrop-filter:")).map(([, selector]) => selector.slice(-80));
    expect(bare).toEqual([]);
  }
});
