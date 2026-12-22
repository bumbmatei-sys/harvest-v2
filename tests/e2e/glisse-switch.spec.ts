import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { smallTouchTargets } from "./helpers/touch-targets";
import { BRAND_THEMES } from "../../src/lib/theme-registry";

// The Glisse switch (founder, 22 Dec 2026) arrives in its own chunk after the page is usable; the plain switch of the same size stands there until
// then, keeps working, and stays if the chunk cannot load.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const chunk = /glisse|components_ui_glass|ui\/glass/i;

async function notifications(page: Page) {
  await signIn(page);
  const workspace = await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json();
  return `/workspaces/${workspace.tenantId}/crm/people?settings=notifications`;
}
const first = (page: Page) => page.getByRole("dialog").getByRole("switch").first();
const box = async (page: Page) => { const at = (await first(page).boundingBox())!; return [at.x, at.y, at.width, at.height].map(Math.round); };

test("the switch is swapped in without moving, and a tap works before and after", async ({ page }) => {
  test.setTimeout(180_000);
  const url = await notifications(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(chunk, async (route) => { await held; await route.continue(); });
  await page.goto(url);
  const one = first(page);
  await expect(one).toBeEnabled();
  await expect(page.locator(".lg-switch")).toHaveCount(0);
  const before = await box(page), was = await one.getAttribute("aria-checked");
  await one.tap();
  await expect(one).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
  await page.locator("body").evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  release();
  await expect(one).toHaveClass(/lg-switch/);
  expect(await box(page)).toEqual(before);
  await expect(one).toBeEnabled();
  await one.tap();
  await expect(one).toHaveAttribute("aria-checked", was!);
  await expect(one).toHaveAttribute("data-state", was === "true" ? "checked" : "unchecked");
  expect((await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await smallTouchTargets(page, { scope: "[role=dialog]", heightOnly: true })).toEqual([]);
});

test("if the chunk cannot load, the plain switch stays and works", async ({ page }) => {
  test.setTimeout(180_000);
  const url = await notifications(page);
  let blocked = 0;
  await page.route(chunk, (route) => { blocked += 1; return route.abort(); });
  await page.goto(url);
  const one = first(page);
  await expect(one).toBeEnabled();
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(page.locator(".lg-switch")).toHaveCount(0);
  const was = await one.getAttribute("aria-checked");
  await one.tap();
  await expect(one).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
});

test("the white knob shows on the accent of every theme, day and night", async ({ page }) => {
  await page.goto("/sign-in");
  const low = await page.evaluate((themes) => {
    const probe = document.body.appendChild(document.createElement("div")), context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    probe.style.background = "var(--lg-on)";
    const luminance = (colour: string) => {
      context.clearRect(0, 0, 1, 1); context.fillStyle = colour; context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255).map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const found: string[] = [];
    for (const theme of themes) for (const mode of ["light", "dark"]) {
      document.documentElement.dataset.brandTheme = theme; document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark");
      const ratio = 1.05 / (luminance(getComputedStyle(probe).backgroundColor) + 0.05);
      if (ratio < 3) found.push(`${theme} ${mode} ${ratio.toFixed(2)}`);
    }
    return found;
  }, [...BRAND_THEMES]);
  expect(low).toEqual([]);
});

// Pictures for the founder: three themes, day and night.
for (const theme of ["original", "terracotta", "emerald"]) {
  for (const mode of ["light", "dark"] as const) {
    test(`pictures ${theme} ${mode}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.addInitScript(([brand, scheme]) => { localStorage.setItem("harvest-brand-theme", brand); localStorage.setItem("harvest-color-mode", scheme); }, [theme, mode]);
      await page.goto("/sign-in");
      await page.goto(await notifications(page));
      await expect(first(page)).toHaveClass(/lg-switch/);
      for (const name of ["Office", "Volunteers"]) await page.getByRole("dialog").getByRole("switch", { name }).tap(); // some off, to show both states
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `audit-shots/switch-${theme}-${mode}.png` });
    });
  }
}
