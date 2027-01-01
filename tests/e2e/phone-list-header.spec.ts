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

test.use({ actionTimeout: 30_000 });
test("phone list header: search, filter, then a primary +", async ({ page }) => {
  test.setTimeout(400_000);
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

  // The sheet holds no second "Add": filters and sorting first, everything else in its own "More" group.
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  const head = page.locator('main [data-phone-slot="actions"]');
  await head.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator("[data-phone-more-group]")).toHaveText("More");
  await expect(sheet.getByRole("button", { name: "Add person" })).toHaveCount(0);
  for (const name of [/^Select$/, /Import/]) {
    const row = sheet.getByRole("button", { name }).or(sheet.getByRole("link", { name })).first();
    await expect(row).toBeVisible();
    // Both measured at once: the sheet is still sliding up.
    await expect.poll(async () => (await row.boundingBox())!.y - (await sheet.locator("[data-phone-more-group]").boundingBox())!.y).toBeGreaterThan(0);
  }
  await page.waitForTimeout(600);
  // One icon size, one left edge for icons and one for words, one kind of heading, one divider.
  const look = await sheet.evaluate((dialog) => {
    const left = (element: Element) => Math.round(element.getBoundingClientRect().left);
    const rows = [...dialog.querySelectorAll("button, a[href]")].filter((row) => row.querySelector("svg") && !row.getAttribute("aria-label") && row.textContent!.trim());
    const words = (row: Element) => { const range = document.createRange(); const text = [...row.childNodes].filter((node) => node.nodeType === 3 && node.textContent!.trim()).at(0)!; range.selectNodeContents(text); return Math.round(range.getBoundingClientRect().left); };
    const headings = [...dialog.querySelectorAll("[data-phone-more-group], [role=group] > p")];
    return { sizes: [...new Set(rows.map((row) => Math.round(row.querySelector("svg")!.getBoundingClientRect().width)))], icons: [...new Set(rows.map((row) => left(row.querySelector("svg")!)))],
      words: [...new Set(rows.map(words))], headings: [...new Set(headings.map((heading) => `${left(heading) + Math.round(parseFloat(getComputedStyle(heading).paddingLeft))} ${getComputedStyle(heading).fontSize} ${getComputedStyle(heading).fontWeight}`))],
      dividers: [...new Set(rows.slice(0, -1).map((row) => getComputedStyle(row).borderBottomWidth))] };
  });
  expect(look.sizes).toEqual([21]);
  expect(look.icons).toHaveLength(1);
  expect(look.words).toHaveLength(1);
  expect(look.headings).toHaveLength(1);
  expect(look.dividers).toEqual(["1px"]);
  await page.screenshot({ caret: "initial", path: `${process.env.B1_SHOTS ?? "audit-shots"}/list-people-sheet-390.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator('main [data-phone-list-head] input[type="search"]')).toHaveAttribute("placeholder", "Search");

  // Filter and + are both 44px, with the same gap on each side of the filter.
  const row = page.locator("main [data-phone-list-head]").first();
  const [field, filter, plus] = await Promise.all([row.locator('[data-phone-slot="lead"]').first(), head.locator("[data-phone-more]"), head.locator("[data-list-add]")].map(async (part) => (await part.first().boundingBox())!));
  for (const button of [filter, plus]) expect([Math.round(button.width), Math.round(button.height)]).toEqual([44, 44]);
  expect(Math.abs((filter.x - field.x - field.width) - (plus.x - filter.x - filter.width))).toBeLessThanOrEqual(1);
  await expect(page.locator('main [data-phone-list-head] input[type="search"]')).toHaveAttribute("placeholder", "Search");

  // A set filter, or a changed order, shows on the button and in its name.
  await page.goto(`/workspaces/${tenant}/crm/people?f=name~contains~a`);
  await expect(head.getByRole("button", { name: "Filters, on", exact: true })).toHaveAttribute("data-active", "true");
  // In the brand's color, not only a faint fill.
  expect(await head.locator("[data-phone-more]").evaluate((button) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--primary)";
    const primary = getComputedStyle(probe).color;
    probe.remove();
    return getComputedStyle(button).color === primary;
  })).toBe(true);
  for (const [path, name] of [["crm/companies", "Organizations"], ["newsletter/campaigns", "Newsletter"], ["crm/forms", "Forms"]]) {
    await page.goto(`/workspaces/${tenant}/${path}`);
    await expect(page.locator('main [data-phone-list-head] input[type="search"]').first(), name).toHaveAttribute("placeholder", "Search");
  }
  await page.goto(`/workspaces/${tenant}/crm/forms`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await head.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Name (A to Z)", exact: true }).click();
  await expect(head.getByRole("button", { name: "Filters, on", exact: true })).toHaveAttribute("data-active", "true");

  await page.waitForTimeout(600);
  await page.screenshot({ caret: "initial", path: `${process.env.B1_SHOTS ?? "audit-shots"}/list-forms-filters-on-390.png` });
  // A status chosen in that sheet counts as a filter too.
  await head.getByRole("button", { name: "Filters, on", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Recently edited", exact: true }).click();
  await expect(head.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
  await head.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Filter: Draft", exact: true }).click();
  await expect(head.getByRole("button", { name: "Filters, on", exact: true })).toBeVisible();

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

test("phone list header with large text, and the set filter in dark", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people?f=name~contains~a`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  const actions = page.locator('main [data-phone-slot="actions"]');
  const filter = actions.locator("[data-phone-more]"), plus = actions.locator("[data-list-add]").first();
  // Text set to 150%: both buttons grow alike.
  await page.evaluate(() => { document.documentElement.style.fontSize = "150%"; });
  await expect.poll(async () => { const a = (await filter.boundingBox())!, b = (await plus.boundingBox())!; return [Math.round(a.width - b.width), Math.round(a.height - b.height)]; }).toEqual([0, 0]);
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; document.documentElement.dataset.theme = "dark"; document.documentElement.classList.add("dark"); });
  await page.waitForTimeout(400);
  // The set filter's icon stands at least 3:1 from its tint.
  const ratio = await filter.evaluate((button) => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const read = (...layers: string[]) => { context.clearRect(0, 0, 1, 1); for (const layer of layers) { context.fillStyle = layer; context.fillRect(0, 0, 1, 1); } return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const light = (rgb: number[]) => rgb.map((v) => v / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, at) => sum + v * [0.2126, 0.7152, 0.0722][at]!, 0);
    const header = button.closest(".phone-header-curve") ?? document.querySelector(".phone-header-curve")!;
    const tint = light(read(getComputedStyle(header).backgroundColor, getComputedStyle(button).backgroundColor)), ink = light(read(getComputedStyle(button).color));
    return (Math.max(tint, ink) + 0.05) / (Math.min(tint, ink) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(3);
});
