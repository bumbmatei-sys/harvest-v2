import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type APIResponse, type Page, type Route } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { smallTouchTargets } from "./helpers/touch-targets";
import { BRAND_THEMES } from "../../src/lib/theme-registry";

// The Glisse switch (founder, 22 Dec 2026) arrives in its own chunk after the page is usable; the plain switch of the same size stands there until
// then, keeps working, and stays if the chunk cannot load.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
// The chunk is found by what is in it, not by its name: a production build names chunks by hash.
async function onSwitchChunk(page: Page, act: (route: Route, response: APIResponse) => Promise<void>) {
  await page.route("**/_next/**/*.js*", async (route) => {
    const response = await route.fetch({ maxRetries: 1 });
    if ((await response.text()).includes("lg-switch")) await act(route, response);
    else await route.fulfill({ response });
  });
}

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
  await onSwitchChunk(page, async (route, response) => { await held; await route.fulfill({ response }); });
  await page.goto(url);
  const one = first(page);
  await expect(one).toBeEnabled();
  await expect(page.locator(".lg-switch")).toHaveCount(0);
  // The pop-up zooms in as it opens: measure the switch once that has finished, or the two boxes differ by the zoom.
  await page.getByRole("dialog").evaluate((panel) => Promise.all(panel.getAnimations().map((animation) => animation.finished)).then(() => undefined));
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
  await onSwitchChunk(page, (route) => { blocked += 1; return route.abort(); });
  await page.goto(url);
  const one = first(page);
  await expect(one).toBeEnabled();
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(page.locator(".lg-switch")).toHaveCount(0);
  const was = await one.getAttribute("aria-checked");
  await one.tap();
  await expect(one).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
  // The knob sits on the side of its state: right when on, left when off.
  for (const state of [was === "true" ? "false" : "true", was!]) {
    await expect(one).toHaveAttribute("aria-checked", state);
    await expect.poll(async () => {
      const track = (await one.boundingBox())!, knob = (await one.locator('[data-slot="switch-thumb"]').boundingBox())!;
      return knob.x + knob.width / 2 > track.x + track.width / 2 ? "true" : "false";
    }).toBe(state);
    if (state !== was) await one.tap();
  }
});

test("after a scroll or a drag that began on a switch, its label and the keyboard still work, and a disabled group stays off limits", async ({ page }) => {
  test.setTimeout(180_000);
  const url = await notifications(page);
  await page.goto(url);
  const one = first(page);
  await expect(one).toHaveClass(/lg-switch/);
  const cdp = await page.context().newCDPSession(page);
  const gesture = async (dx: number, dy: number) => {
    const at = (await one.boundingBox())!, x = at.x + at.width / 2, y = at.y + at.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
  };
  const state = async () => await one.getAttribute("aria-checked") === "true";
  const flips = async (act: () => Promise<unknown>, how: string) => {
    const before = await state();
    await act();
    await expect.poll(state, how).toBe(!before);
  };
  // The row's text is part of the switch's label.
  const label = () => page.getByRole("dialog").getByText("Task due reminders", { exact: true }).tap();
  await gesture(0, -200);
  await flips(label, "label after a scroll");
  await gesture(0, -200);
  await flips(async () => { await one.focus(); await page.keyboard.press("Space"); }, "Space after a scroll");
  await gesture(40, 0);
  await flips(label, "label after a drag");
  await flips(() => one.tap(), "tap");
  // A disabled fieldset around it: neither touch, the label nor the keyboard changes it.
  await one.evaluate((node) => { const group = document.createElement("fieldset"); node.before(group); group.append(node); group.disabled = true; });
  const before = await state();
  await one.tap({ force: true });
  await gesture(40, 0);
  await gesture(-40, 0);
  await page.waitForTimeout(500);
  expect(await state()).toBe(before);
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
