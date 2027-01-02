import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The form editor's Build / Settings / Preview bar on a phone (founder, 1 January 2027): while the form scrolls, nothing shows through it, above it,
// beside it or in the corners its rounding leaves. Synthetic data only.
const folder = process.env.B1_SHOTS ?? "audit-shots";

test("form editor on a phone: nothing shows around the views bar while scrolling", async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(folder, { recursive: true });
  await page.setViewportSize({ width: 390, height: 600 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/crm/forms`, { headers: { origin }, data: { template: "prayer", destination: { type: "people" } } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/crm/forms/${id}`);
  const bar = page.locator("[data-form-views]");
  await expect(bar.getByRole("button", { name: "Settings", exact: true })).toBeVisible({ timeout: 180_000 });
  // No card around the three views (founder, 2 Jan): no box, no shadow, no rounded corners; one thin line under them.
  expect(await bar.evaluate((strip) => { const style = getComputedStyle(strip); return [style.boxShadow, style.borderTopWidth, style.borderLeftWidth, style.borderTopLeftRadius, style.borderBottomWidth]; })).toEqual(["none", "0px", "0px", "0px", "1px"]);
  // A tap on a view works wherever the form is scrolled to: a block's own invisible edit button passes under the bar.
  await page.setViewportSize({ width: 390, height: 600 });
  for (const top of [330, 420, 560]) {
    await page.locator("main").evaluate((main, value) => { main.scrollTop = value; }, top);
    await page.waitForTimeout(400);
    const settings = bar.getByRole("button", { name: "Settings", exact: true });
    // A tap where the button is, not Playwright's click: that one scrolls the page until nothing is in the way.
    const box = (await settings.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(settings, `scrolled ${top}: Settings opens`).toHaveAttribute("aria-current", "step");
    await bar.getByRole("button", { name: "Build", exact: true }).click({ timeout: 5_000 });
    await expect(bar.getByRole("button", { name: "Build", exact: true })).toHaveAttribute("aria-current", "step");
  }
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 600 });
    await page.locator("main").evaluate((main) => { main.scrollTop = 0; });
    const gap = () => bar.evaluate((strip) => strip.getBoundingClientRect().top - strip.closest("main")!.getBoundingClientRect().top);
    const rest = await gap();
    await page.locator("main").evaluate((main) => { main.scrollTop = 330; });
    await page.waitForTimeout(400);
    expect(Math.abs(await gap() - rest), `${width}: the bar stays where it was`).toBeLessThanOrEqual(1);
    const leaks = await page.evaluate(() => {
      const strip = document.querySelector("[data-form-views]")!, box = strip.getBoundingClientRect(), top = document.querySelector("main")!.getBoundingClientRect().top;
      // The two top corners, beside the bar and above it. The header's own curve may lie over the very top: it is not the page scrolling through.
      const points = [[box.left + 1, box.top + 1], [box.right - 1, box.top + 1], [4, box.top + 2], [innerWidth - 4, box.top + 2], [4, box.bottom - 2], [innerWidth / 2, top + 2], [innerWidth / 2, box.top - 2]] as const;
      return points.flatMap(([x, y]) => { const hit = document.elementFromPoint(x, y); return hit?.closest("[data-form-views-cover], header") ? [] : [`${Math.round(x)},${Math.round(y)} ${hit?.outerHTML.slice(0, 80)}`]; });
    });
    expect(leaks, `${width}: the page does not show around the bar`).toEqual([]);
    expect(await bar.evaluate((strip) => { const style = getComputedStyle(strip); return [style.backdropFilter, /\/\s*0?\.\d+\)|rgba\([^)]*, 0?\.\d+\)/.test(style.backgroundColor)]; }), `${width}: solid`).toEqual(["none", false]);
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(400);
      await page.screenshot({ caret: "initial", path: `${folder}/form-bar-scrolled-${width}-${mode}.png` });
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
  }
});
