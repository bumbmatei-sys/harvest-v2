import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// R5-5 Prayer (navigation reference, Personal → Prayer): a private list with today's progress, chips, and a sheet to read, mark, edit and delete one prayer. Synthetic data only.
// Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Prayer: add, pray, mark answered, edit and delete a private prayer", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/account/prayer");
  const today = page.locator("[data-prayer-today]");
  await expect(page.getByRole("heading", { name: "Prayer", level: 1 })).toBeVisible();
  await expect(page.getByText("No prayers yet")).toBeVisible();
  await expect(today).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a prayer" }).filter({ visible: true })).toHaveCount(1);
  await audit(page, "prayer-empty");

  // Two prayers through the form.
  for (const [title, body] of [["Tanzania outreach", "For the team and the people we will meet."], ["Family and friends", ""]]) {
    // The first one starts from the empty screen's own button.
    await page.getByRole("button", { name: title === "Tanzania outreach" ? "Add a prayer" : "New prayer" }).filter({ visible: true }).click();
    const form = page.locator("[data-prayer-form]");
    await form.getByLabel("Prayer for").fill(title);
    if (body) await form.getByLabel(/^Details/).fill(body);
    if (title === "Tanzania outreach") await audit(page, "prayer-form", "[data-prayer-form]");
    await form.getByRole("button", { name: "Save prayer" }).click();
    await expect(form).toBeHidden();
  }
  const rows = page.getByTestId("prayer-row");
  await expect(rows).toHaveCount(2);
  await expect(today.getByText("0 of 2")).toBeVisible();
  await audit(page, "prayer-list");

  // Pray next opens the first unprayed one; "I prayed today" counts it.
  await today.getByRole("button", { name: "Pray next" }).click();
  const detail = page.locator("[data-prayer-detail]");
  await audit(page, "prayer-detail", "[data-prayer-detail]");
  await detail.getByRole("button", { name: "I prayed today" }).click();
  await expect(detail.getByRole("button", { name: "Undo prayed today" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(today.getByText("1 of 2")).toBeVisible();
  await audit(page, "prayer-prayed");
  await rows.last().click();
  await page.locator("[data-prayer-detail]").getByRole("button", { name: "I prayed today" }).click();
  await page.keyboard.press("Escape");
  await expect(today.getByText("2 of 2")).toBeVisible();
  await expect(today.getByText("All caught up")).toBeVisible();

  // Answered moves it out of Active and into Answered.
  await rows.first().click();
  await page.locator("[data-prayer-detail]").getByRole("button", { name: "Mark answered" }).click();
  await page.keyboard.press("Escape");
  await expect(today.getByText("1 of 1")).toBeVisible();
  await audit(page, "prayer-answered-row");
  const chips = page.getByRole("navigation", { name: "Prayer filters" });
  await chips.getByRole("button", { name: "Answered" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Answered");
  await chips.getByRole("button", { name: "Active" }).click();
  await expect(rows).toHaveCount(1);
  await chips.getByRole("button", { name: "All" }).click();

  // The header search narrows the list; the ••• sheet holds New prayer.
  await page.getByRole("searchbox", { name: "Search prayers" }).fill("tanzania");
  await expect(rows).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search prayers" }).fill("");
  await page.locator("[data-phone-more]").click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "New prayer" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Desktop: the search box narrows the list to what is typed.
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const search = page.getByRole("searchbox", { name: "Search prayers" });
    await search.fill("tanzania");
    await expect(rows).toHaveCount(1);
    await search.fill("zzzz");
    await expect(rows).toHaveCount(0);
    await search.fill("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} sideways`).toBe(true);
    await page.screenshot({ path: `${dir}/desktop-search-prayer-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Save bookmark puts the prayer on Saved; Remove from Saved takes it off.
  await rows.first().click();
  const pin = page.locator("[data-prayer-detail] [data-pin]");
  await expect(pin).toHaveText("Save bookmark");
  await pin.click();
  await expect(pin).toHaveText("Remove from Saved");
  expect(((await (await page.request.get("/api/account/pins")).json()) as { pins: { itemType: string }[] }).pins.map((row) => row.itemType)).toEqual(["prayer"]);
  await pin.click();
  await expect(pin).toHaveText("Save bookmark");
  expect(((await (await page.request.get("/api/account/pins")).json()) as { pins: unknown[] }).pins).toEqual([]);
  await page.keyboard.press("Escape");

  // The data survives a reload; edit and delete.
  await page.reload();
  await expect(page.getByTestId("prayer-row")).toHaveCount(2);
  await expect(page.locator("[data-prayer-today]").getByText("1 of 1")).toBeVisible();
  await page.getByTestId("prayer-row").filter({ hasText: "Family and friends" }).click();
  await page.locator("[data-prayer-detail]").getByRole("button", { name: "Edit prayer" }).click();
  const edit = page.locator("[data-prayer-form]");
  await edit.getByLabel("Prayer for").fill("Family and close friends");
  await edit.getByRole("button", { name: "Save prayer" }).click();
  await expect(page.getByTestId("prayer-row").filter({ hasText: "Family and close friends" })).toBeVisible();
  await page.getByTestId("prayer-row").filter({ hasText: "Family and close friends" }).click();
  await page.locator("[data-prayer-detail]").getByRole("button", { name: "Delete prayer" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete prayer" }).click();
  await expect(page.getByTestId("prayer-row")).toHaveCount(1);
  expect((await page.request.get("/api/account/prayers")).ok()).toBe(true);
});
