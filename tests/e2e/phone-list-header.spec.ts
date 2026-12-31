import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The phone list header (founder, 30 Dec 2026): Search, then the filter icon, then a primary +, on one row, on every list that can add. Synthetic data only.
const shot = async (page: Page, name: string) => {
  const folder = process.env.B1_SHOTS ?? "audit-shots";
  await mkdir(folder, { recursive: true });
  for (const width of [360, 390, 430, 1280]) {
    await page.setViewportSize({ width, height: width > 1024 ? 900 : 844 });
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(500);
      await page.screenshot({ caret: "initial", path: `${folder}/list-${name}-${width}-${mode}.png` });
    }
  }
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 390, height: 844 });
};

async function order(page: Page, label: string) {
  const head = page.locator("main [data-phone-list-head]").first();
  const search = head.locator('[data-phone-slot="lead"]').first(), add = head.locator('[data-phone-slot="actions"] [data-list-add]').first();
  await expect(add, `${label}: the + is in the list header`).toBeVisible();
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const [s, a] = [(await search.boundingBox())!, (await add.boundingBox())!];
    expect(a.width, `${label} ${width}: + is 44px to tap`).toBeGreaterThanOrEqual(44);
    expect(a.height, `${label} ${width}: + is 44px to tap`).toBeGreaterThanOrEqual(44);
    expect(a.x, `${label} ${width}: + after the search`).toBeGreaterThanOrEqual(s.x + s.width - 1);
    expect(Math.abs(a.y + a.height / 2 - (s.y + s.height / 2)), `${label} ${width}: one row`).toBeLessThanOrEqual(3);
    expect(a.x + a.width, `${label} ${width}: on screen`).toBeLessThanOrEqual(width);
    // Every other control of the row (the filter, the ••• ) stands before the +.
    for (const other of await head.locator('[data-phone-slot="chips-end"] button:visible, [data-phone-slot="actions"] [data-phone-more]:visible').all()) {
      const box = (await other.boundingBox())!;
      expect(box.x + box.width, `${label} ${width}: the + is last`).toBeLessThanOrEqual(a.x + 1);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("phone list header: search, filter, then a primary +", async ({ page }) => {
  test.setTimeout(600_000);
  const headers = { origin };
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

  for (const [name, path] of [["people", "crm/people"], ["tasks", "crm/tasks"], ["forms", "crm/forms"], ["events", "events"], ["communities", "communities"], ["newsletter", "newsletter/campaigns"]] as const) {
    await page.goto(`/workspaces/${tenant}/${path}`);
    await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true", { timeout: 180_000 });
    await order(page, name);
    // Where the list's filters and sorting are in that sheet, its button is the filter icon, named "Filters", never an ellipsis.
    if (name === "people" || name === "forms") {
      const filters = page.locator('main [data-phone-slot="actions"]').getByRole("button", { name: "Filters", exact: true });
      await expect(filters, `${name}: the filter icon`).toBeVisible();
      await expect(filters.locator("svg.lucide-sliders-horizontal")).toBeVisible();
      await filters.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await shot(page, name);
  }

  // The + is the brand's primary button, and it opens the list's own create dialog.
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  const add = page.locator('main [data-phone-slot="actions"] [data-list-add]').first();
  const colours = await add.evaluate((element) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.background = "var(--primary)";
    const primary = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { fill: getComputedStyle(element, "::before").backgroundColor, primary };
  });
  expect(colours.fill).toBe(colours.primary);
  await add.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
