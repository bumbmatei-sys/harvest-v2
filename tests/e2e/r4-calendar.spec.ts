import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Ministry Calendar (unified phone tool pattern: title · search · chips · flat list · •••).
// Synthetic ministry only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => {
    const root = document.documentElement;
    root.dataset.theme = value;
    root.classList.toggle("dark", value === "dark");
  }, mode);
  await settleForAxe(page);
}

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Ministry Calendar on unified phones: search, chips, flat list, Connect calendar behind •••", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;

  await page.goto(`/workspaces/${tenant}/calendar`);
  const phone = page.locator("[data-home-calendar-phone]");
  await expect(phone).toBeVisible();

  const search = phone.getByRole("searchbox", { name: "Search schedule" });
  await expect(search).toBeVisible();

  const chips = phone.getByRole("navigation", { name: "Show schedule" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Events", "Tasks"]);

  await audit(page, "calendar");

  await chips.getByRole("button", { name: "Events" }).click();
  await expect(chips.getByRole("button", { name: "Events" })).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: "Tasks" }).click();
  await expect(chips.getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: "All" }).click();

  await search.fill("Nonexistent synthetic item");
  await expect(phone).toContainText("No matching items");
  await search.fill("");

  await phone.locator("[data-phone-more]").click();
  const connectAction = page.getByRole("dialog").getByRole("button", { name: "Connect calendar" });
  await expect(connectAction).toBeVisible();
  await connectAction.click();
  await expect(page.getByRole("dialog", { name: "Connect calendar" })).toBeVisible();
  await page.keyboard.press("Escape");
});
