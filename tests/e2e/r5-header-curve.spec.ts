import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { BRAND_THEMES } from "../../src/lib/theme-registry";

// Every phone header ends in a curve (founder, 22 Dec 2026): no line under it, and the header draws the two rounded top corners of the content below.
// Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the curved header ships with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function mode(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((next) => { const root = document.documentElement; root.dataset.theme = next; root.classList.toggle("dark", next === "dark"); }, value);
  await settleForAxe(page);
}
/** The first visible curved header: its bottom line, the corner strip under it, and whether anything sticks out sideways. */
const header = (page: Page) => page.evaluate(() => {
  const found = [...document.querySelectorAll<HTMLElement>(".phone-header-curve")].find((el) => el.getClientRects().length > 0);
  if (!found) return null;
  const after = getComputedStyle(found, "::after");
  return { line: getComputedStyle(found).borderBottomWidth, strip: after.content !== "none" && after.height === "20px" && after.backgroundImage.includes("radial-gradient"),
    sideways: document.documentElement.scrollWidth > window.innerWidth };
});

test("Header curve: every phone header has no line and a rounded top under it", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const contacts = [];
  for (const name of ["Daniel Grant", "Ruth Lane", "Maria Santos", "Peter Cole", "Anna Reed", "John Ellis", "Grace Hall", "Mark Stone", "Lydia Fox", "Sam Carter", "Joy Bell", "Noah West"]) contacts.push((await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name } })).json()).id as string);
  const screens: [string, string, boolean][] = [
    ["home", `${root}/home`, true], ["people", `${root}/crm/people`, true], ["record", `${root}/crm/people/${contacts[0]}`, true], ["settings", `${root}/settings`, true],
    ["tasks", `${root}/crm/tasks`, false], ["events", `${root}/events`, false], ["docs", `${root}/docs`, false], ["files", `${root}/files`, false], ["communities", `${root}/communities`, false],
    ["my-home", "/account/welcome", false], ["connect", "/account/connect", true], ["notes", "/account/notes", false], ["prayer", "/account/prayer", false],
    ["my-communities", "/account/communities", false], ["preferences", "/account/preferences", false], ["bible", "/bible", true],
  ];
  const failures: string[] = [];
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [name, url, picture] of screens) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await settleForAxe(page);
      const state = await header(page);
      if (!state || state.line !== "0px" || !state.strip || state.sideways) failures.push(`${name} ${width}: ${JSON.stringify(state)}`);
      if (width === 390 && picture) for (const value of ["light", "dark"] as const) { await mode(page, value); await page.screenshot({ path: `${dir}/curve-${name}-390-${value}.png` }); }
    }
  }
  // Every palette, Day and Night: the header's colour can be told from the content's.
  await page.goto(`${root}/home`);
  await page.locator(".phone-header-curve").first().waitFor();
  for (const brand of BRAND_THEMES) for (const value of ["light", "dark"] as const) {
    const ratio = await page.evaluate(([theme, next]) => {
      const html = document.documentElement; html.dataset.brandTheme = theme; html.dataset.theme = next; html.classList.toggle("dark", next === "dark");
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const lum = (colour: string) => {
        canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let el: HTMLElement | null = document.querySelector("#main-content"), under = "rgba(0, 0, 0, 0)";
      while (el && under === "rgba(0, 0, 0, 0)") { under = getComputedStyle(el).backgroundColor; el = el.parentElement; }
      const [high, low] = [lum(getComputedStyle(document.querySelector(".phone-header-curve")!).backgroundColor), lum(under)].sort((x, y) => y - x);
      return (high + 0.05) / (low + 0.05);
    }, [brand, value] as const);
    if (ratio < 1.04) failures.push(`${brand} ${value}: header and content too close (${ratio.toFixed(3)})`);
  }
  // Scrolled: the header stays and the list slides under its corners.
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto(`${root}/crm/people`);
  await settleForAxe(page);
  await page.locator("#main-content").evaluate((el) => el.scrollTo(0, 120));
  await mode(page, "light");
  await page.screenshot({ path: `${dir}/curve-people-scrolled-390-light.png` });
  await mode(page, "dark");
  await page.screenshot({ path: `${dir}/curve-people-scrolled-390-dark.png` });
  expect(failures).toEqual([]);
});
