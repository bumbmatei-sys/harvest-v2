import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { BRAND_THEMES } from "../../src/lib/theme-registry";

// The gliding glass selection (founder, 22 Dec 2026): it lies under the chosen item of the bottom bar and of a switcher, follows the choice, adds no
// layout jump, and with reduced motion nothing is drawn. Screenshots and the clip go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
const dir = process.env.R4_SHOTS ?? "audit-shots";

const workspace = async (page: Page) => {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
};
/** Where the glass lies against the chosen item: the distance between their centres, sideways. */
const offset = (page: Page, row: string, item: string) => page.locator(row).filter({ visible: true }).first().evaluate((node, selector) => {
  const glass = node.querySelector<HTMLElement>(":scope > [data-glass-selection]"), chosen = node.querySelector<HTMLElement>(selector as string);
  if (!glass || glass.hidden || !chosen) return 999;
  const a = glass.getBoundingClientRect(), b = chosen.getBoundingClientRect();
  return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2));
}, item);

test.describe("with motion", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test("glass follows the bottom bar and a switcher", async ({ page }) => {
    test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    const tenant = await workspace(page);
    await page.goto(`/workspaces/${tenant}/home`);
    const bar = "[data-phone-tabs]";
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]"), { timeout: 60_000 }).toBeLessThan(1.5);
    const size = await page.locator(bar).boundingBox();
    const frames = async (name: string, act: () => Promise<unknown>) => {
      await act();
      for (let frame = 0; frame < 8; frame++) await page.screenshot({ path: `${dir}/clip-${name}-${frame}.png` });
    };
    await frames("bar", () => page.locator("[data-phone-tabs] a").nth(2).tap());
    await expect(page).toHaveURL(/crm/);
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]")).toBeLessThan(1.5);
    expect(await page.locator(bar).boundingBox()).toEqual(size);
    await page.goto(`/workspaces/${tenant}/events`);
    const chips = 'nav:has(> [data-chip])';
    await expect.poll(() => offset(page, chips, '[aria-pressed="true"], [aria-current="page"]')).toBeLessThan(1.5);
    await frames("switcher", () => page.locator(chips).first().locator("[data-chip]").nth(1).tap());
    await expect.poll(() => offset(page, chips, '[aria-pressed="true"], [aria-current="page"]')).toBeLessThan(1.5);
    for (const theme of ["original", "terracotta", "emerald"]) for (const mode of ["light", "dark"]) {
      await page.evaluate(([brand, scheme]) => { const root = document.documentElement; root.dataset.brandTheme = brand; root.dataset.theme = scheme; root.classList.toggle("dark", scheme === "dark"); }, [theme, mode]);
      await settleForAxe(page);
      expect.soft((await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze()).violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))), `${theme} ${mode}`).toEqual([]);
      await page.screenshot({ path: `${dir}/glass-${theme}-${mode}-390.png` });
    }
  });
});

test("with reduced motion the plain look stays", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  const tenant = await workspace(page);
  await page.goto(`/workspaces/${tenant}/events`);
  await expect(page.locator("main")).toBeVisible();
  await page.waitForTimeout(3_000);
  await expect(page.locator("[data-glass-on], [data-glass-rim]")).toHaveCount(0);
});

test("desktop switchers: the glass lies under the chosen chip and follows it, light and dark", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const tenant = await workspace(page);
  await page.goto(`/workspaces/${tenant}/events`);
  const row = 'nav:has(> [data-chip])', on = '[aria-current="page"], [aria-pressed="true"]';
  await expect.poll(() => offset(page, row, on), { timeout: 60_000 }).toBeLessThan(1.5);
  await page.locator(row).filter({ visible: true }).first().getByText("Month").click();
  await expect.poll(() => offset(page, row, on)).toBeLessThan(1.5);
  for (const theme of ["original", "terracotta", "emerald"]) for (const mode of ["light", "dark"]) {
    await page.evaluate(([brand, scheme]) => { const root = document.documentElement; root.dataset.brandTheme = brand; root.dataset.theme = scheme; root.classList.toggle("dark", scheme === "dark"); }, [theme, mode]);
    await settleForAxe(page);
    expect.soft((await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze()).violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))), `${theme} ${mode}`).toEqual([]);
    await page.screenshot({ path: `${dir}/glass-${theme}-${mode}-1440.png` });
  }
});

test("inside a shrunken ancestor, as a dialog zooming in, and on the public Discover page, the glass still fits its chip", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/discover");
  const row = 'ul:has(> li > [data-chip])', on = '[aria-current="page"], [aria-pressed="true"]';
  const fit = () => page.locator(row).filter({ visible: true }).first().evaluate((node, selector) => {
    const glass = node.querySelector<HTMLElement>(":scope > [data-glass-selection]"), chosen = node.querySelector<HTMLElement>(selector as string);
    if (!glass || glass.hidden || !chosen) return 999;
    return Math.abs(parseFloat(glass.style.width) - chosen.offsetWidth);
  }, on);
  await expect.poll(fit, { timeout: 60_000 }).toBeLessThan(13);
  const before = await fit();
  // The page is scaled down and another chip chosen while it is: the glass takes the chip's own size, not its size on screen.
  await page.addStyleTag({ content: "body { transform: scale(0.8); transform-origin: top left; }" });
  await page.locator(row).filter({ visible: true }).first().locator("[data-chip]").nth(1).click();
  await expect(page.locator(row).filter({ visible: true }).first().locator(on)).toHaveCount(1);
  await expect.poll(fit).toBeLessThan(before + 1.5);
  await page.addStyleTag({ content: "body { transform: none; }" });
  await page.screenshot({ path: `${dir}/glass-discover-1440.png` });
});

// The selection moves on the tap, not when the page arrives (founder, 22 Dec 2026). The tap is kept from navigating, as a page that takes long or
// never comes: the glass moves at once, aria-current stays on the page on screen, and the selection comes back when nothing arrives.
test.describe("while a page does not arrive", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("the glass lies on the tapped item at once and goes back", async ({ page }) => {
    test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
    test.setTimeout(300_000);
    const tenant = await workspace(page);
    await page.goto(`/workspaces/${tenant}/home`);
    const bar = "[data-phone-tabs]";
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]"), { timeout: 60_000 }).toBeLessThan(1.5);
    await page.evaluate(() => window.addEventListener("click", (event) => event.preventDefault(), { capture: true }));
    const tab = page.locator("[data-phone-tabs] a").nth(2), id = await tab.getAttribute("data-phone-tab");
    await tab.tap();
    await expect.poll(() => offset(page, bar, `[data-phone-tab="${id}"]`), { timeout: 400, intervals: [50] }).toBeLessThan(1.5);
    await expect(tab).not.toHaveAttribute("aria-current", "page");
    await expect(tab).toHaveAttribute("data-glass-pending", "");
    await expect(page).toHaveURL(/home/);
    await expect(page.locator("[data-glass-pending]")).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]")).toBeLessThan(1.5);
  });
});

test.describe("a tap back on the page on screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("takes the glass back at once", async ({ page }) => {
    test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
    test.setTimeout(300_000);
    const tenant = await workspace(page);
    await page.goto(`/workspaces/${tenant}/home`);
    const bar = "[data-phone-tabs]";
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]"), { timeout: 60_000 }).toBeLessThan(1.5);
    await page.evaluate(() => window.addEventListener("click", (event) => event.preventDefault(), { capture: true }));
    const tabs = page.locator("[data-phone-tabs] a");
    await tabs.nth(2).tap();
    await expect(page.locator("[data-glass-pending]")).toHaveCount(1);
    await tabs.nth(0).tap();
    await expect(page.locator("[data-glass-pending]")).toHaveCount(0, { timeout: 1_000 });
    await expect.poll(() => offset(page, bar, "[data-dock-chosen]"), { timeout: 2_000 }).toBeLessThan(1.5);
  });
});

// The light glass must not take the keyboard focus ring (a box-shadow) from any button.
test("buttons keep their focus ring with motion on: dialog buttons and the header's picture and bell", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await workspace(page);
  const ring = () => page.evaluate(() => getComputedStyle(document.activeElement!).boxShadow);
  const tabTo = async (target: ReturnType<Page["locator"]>) => {
    for (let n = 0; n < 60; n++) { await page.keyboard.press("Tab"); if (await target.evaluate((node) => node === document.activeElement)) return; }
    throw new Error("not reached by Tab");
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  await page.getByRole("button", { name: "Add task" }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog");
  // The main button waits for the required title, and a disabled button is not a Tab stop.
  await dialog.getByLabel("Title", { exact: true }).fill("Ring check");
  for (const name of ["More details", "Create task"]) {
    await tabTo(dialog.getByRole("button", { name }));
    await expect.poll(ring, { message: name }).toMatch(/0px 0px 0px 3px/);
  }
  if (!unifiedNavOn) return;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/home`);
  // The top row's two controls, with nothing drawn around them (founder, 31 Dec 2026): each still shows its ring to the keyboard.
  const ends = page.locator("[data-top-row] :is(button[data-phone-account], [data-phone-notifications])");
  await expect(ends).toHaveCount(2);
  // The chosen item of the bottom bar, under the glass, keeps its ring too.
  const chosen = page.locator("[data-phone-tabs] > [data-dock-chosen]");
  await expect(page.locator("[data-phone-tabs][data-glass-on]")).toBeAttached({ timeout: 60_000 });
  await tabTo(chosen);
  await expect.poll(ring, { message: "chosen bar item" }).toMatch(/0px 0px 0px 3px/);
  // And that ring stands out from the pill in every theme, light and dark (the ring is drawn solid, the pill is a gradient: the worst stop counts).
  for (const theme of BRAND_THEMES) for (const mode of ["light", "dark"] as const) {
    const worst = await chosen.evaluate((node, [brand, value]) => {
      const root = document.documentElement;
      root.dataset.brandTheme = brand; root.dataset.theme = value; root.classList.toggle("dark", value === "dark");
      node.style.transition = "none";
      const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const light = (color: string) => {
        paint.clearRect(0, 0, 1, 1); paint.fillStyle = color; paint.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => { const c = n / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const probe = document.body.appendChild(document.createElement("div"));
      probe.style.backgroundImage = "var(--hv-dock-active)";
      const stops = getComputedStyle(probe).backgroundImage.match(/(?:rgba?|color|oklab|oklch)\([^()]*\)/g)!;
      probe.remove();
      const colour = /((?:rgba?|color|oklab|oklch)\([^()]*\)) 0px 0px 0px 3px/.exec(getComputedStyle(node).boxShadow)![1];
      const ringLight = light(colour);
      return Math.min(...stops.map((stop) => { const pill = light(stop); return (Math.max(pill, ringLight) + 0.05) / (Math.min(pill, ringLight) + 0.05); }));
    }, [theme, mode] as const);
    expect(worst, `${theme} ${mode}`).toBeGreaterThanOrEqual(3);
  }
  // The bell is a button of its own; the avatar half is the button.
  for (const half of [ends.nth(0), ends.nth(1)]) {
    await tabTo(half);
    await expect.poll(ring).toMatch(/0px 0px 0px 3px/);
  }
});

test.describe("gliding along the bottom bar", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("horizontal slide moves the pill and navigates on release; vertical slide cancels cleanly", async ({ page }) => {
    test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
    test.setTimeout(300_000);
    const tenant = await workspace(page);
    await page.goto(`/workspaces/${tenant}/home`);
    const bar = page.locator("[data-phone-tabs]");
    await expect.poll(() => offset(page, "[data-phone-tabs]", "[data-dock-chosen]"), { timeout: 60_000 }).toBeLessThan(1.5);
    const tabs = bar.locator("a");
    const first = await tabs.nth(0).boundingBox();
    const third = await tabs.nth(2).boundingBox();
    expect(first && third).toBeTruthy();
    const startX = first!.x + first!.width / 2, startY = first!.y + first!.height / 2;
    const endX = third!.x + third!.width / 2;

    // Vertical drag outside the bar cancels cleanly without navigating.
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(endX, startY, { steps: 6 });
    await expect(bar).toHaveAttribute("data-glass-moving", "");
    await page.mouse.move(endX, startY - 90, { steps: 4 });
    await expect(bar).not.toHaveAttribute("data-glass-moving", "");
    await page.mouse.up();
    await expect(page).toHaveURL(/home/);
    await expect.poll(() => offset(page, "[data-phone-tabs]", "[data-dock-chosen]")).toBeLessThan(1.5);

    // Horizontal glide to the third tab navigates on release.
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(endX, startY, { steps: 8 });
    await expect(bar).toHaveAttribute("data-glass-moving", "");
    await page.mouse.up();
    await expect(page).toHaveURL(/crm/);
    await expect.poll(() => offset(page, "[data-phone-tabs]", "[data-dock-chosen]")).toBeLessThan(1.5);
  });
});

