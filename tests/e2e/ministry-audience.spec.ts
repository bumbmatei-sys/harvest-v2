import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// PR B + C: a ministry records its type at creation; owners and admins change it in Ministry settings.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const evidence = "docs/screenshots/ministry-audience";
const sizes = [["phone", 390, 844], ["tablet", 768, 1024], ["desktop", 1440, 1000]] as const;

async function shoot(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" }); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForTimeout(300);
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test("ministry type at creation, in settings, and read-only for viewers", async ({ page, browser }) => {
  test.setTimeout(300000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  await page.goto("/workspaces/new");

  // The ministry type is optional (17 Dec 2026): an empty form asks only for the name, and nothing is sent.
  await page.getByRole("button", { name: "Create ministry", exact: true }).click();
  await expect(page.getByText("Enter a ministry name.", { exact: true })).toBeVisible();
  await expect(page.getByText("Choose a ministry type.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "Fix the highlighted fields and try again." })).toBeVisible();
  await expect(page.getByLabel("Ministry name")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Ministry name").fill("Grace Mission");
  await expect(page.getByRole("radiogroup", { name: "Ministry type" })).toBeVisible();
  await shoot(page, "create");
  await page.getByRole("radio", { name: "Evangelist or missionary", exact: true }).check();
  await page.getByRole("button", { name: "Create ministry", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/home$/);
  // One owned ministry per account: a second one is refused with the typed message (17 Dec 2026).
  const second = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Second ministry" } });
  expect(second.status()).toBe(409);
  expect((await second.json()).error).toBe("You already own a ministry. Each account can own one ministry.");

  const tenant = (await (await page.request.get("/api/workspaces")).json()).find((item: { name: string }) => item.name === "Grace Mission").tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  // Ministry settings left the sidebar; the page stays reachable at its own address (the Settings pop-up has its own spec).
  await page.goto(`/workspaces/${tenant}/settings`);
  await expect(page.getByRole("heading", { name: "Ministry settings", exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Evangelist or missionary", exact: true })).toBeChecked();
  await page.getByRole("radio", { name: "Church", exact: true }).check();
  // Discard puts the saved type back and hides the bar; choosing again brings it back.
  await expect(page.locator('[data-slot="sticky-save-bar"]')).toBeVisible();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Evangelist or missionary", exact: true })).toBeChecked();
  await expect(page.locator('[data-slot="sticky-save-bar"]')).toHaveCount(0);
  await page.getByRole("radio", { name: "Church", exact: true }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // The confirmation is a toast in the polite live region, not an inline alert.
  await expect(page.getByRole("region", { name: "Notifications" }).getByText("Ministry settings saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByText("Ministry settings saved.", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Church", exact: true })).toBeChecked();
  await shoot(page, "settings-owner");

  // A viewer sees the type but cannot change it, in the form or through the API.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  try {
    const viewer = await context.newPage(), email = await signIn(viewer);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "viewer" } })).status()).toBe(200);
    await viewer.goto(`/workspaces/${tenant}/settings`);
    await expect(viewer.getByRole("radio", { name: "Church", exact: true })).toBeChecked();
    await expect(viewer.getByRole("radio", { name: "Church", exact: true })).toBeDisabled();
    await expect(viewer.getByText("Only owners and admins can change ministry settings.", { exact: true })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    expect((await viewer.request.patch(`/api/workspaces/${tenant}/audience`, { headers: { origin }, data: { audience: "ministry_nonprofit" } })).status()).toBe(403);
    await shoot(viewer, "settings-viewer");
  } finally { await context.close(); }
  expect(errors).toEqual([]);
});
