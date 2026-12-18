import { mkdir } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Start a ministry wizard (launch slice step 2): type (optional), name, goal; free forever; one owned ministry per account.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const shots = process.env.WIZARD_SHOTS ?? "test-results/wizard";
const sizes = [["phone", 390, 844], ["desktop", 1440, 1000]] as const;
const types = [["Church", "church"], ["Ministry or nonprofit", "ministry_nonprofit"], ["Evangelist or missionary", "evangelist_missionary"]] as const;

async function scan(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // The page has no shell, so nothing follows the media query after load: set the resolved mode the theme script sets (src/lib/theme.ts).
    await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; }, scheme);
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function freshAccount(browser: Browser) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await signIn(page);
  return { context, page };
}
const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true }).click();
const created = async (page: Page, name: string) => (await (await page.request.get("/api/workspaces")).json()).find((item: { name: string }) => item.name === name) as { tenantId: string; audience: string | null; role: string };

test("the wizard asks type, name and goal, then opens the page for the goal (Home when skipped)", async ({ browser }) => {
  test.setTimeout(300000);
  await mkdir(shots, { recursive: true });
  const { context, page } = await freshAccount(browser);
  try {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/workspaces/new");
    await expect(page.getByRole("heading", { name: "What kind of ministry is this?", exact: true })).toBeVisible();
    await expect(page.getByText("Step 1 of 3", { exact: true })).toBeVisible();
    // Full-screen onboarding: no sidebar, no shell header, no phone dock; only the logo row with a Sign out button.
    await expect(page.locator('[data-sidebar], [data-shell-header]')).toHaveCount(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    // Free forever: no plan, trial or card anywhere in the flow.
    await expect(page.getByText(/trial|card|plan|billing|upgrade/i)).toHaveCount(0);
    // 44px tap targets on the phone.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const target of [page.getByRole("button", { name: "Next", exact: true }), page.getByRole("button", { name: "Skip", exact: true }), page.getByRole("link", { name: "Not now", exact: true }), page.getByRole("button", { name: "Sign out", exact: true }), ...types.map(([label]) => page.getByRole("radio", { name: label, exact: true }).locator("xpath=ancestor::label[1]"))]) {
      const box = (await target.boundingBox())!;
      expect(box.height, "tap target height").toBeGreaterThanOrEqual(43.5);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await scan(page, "step1-type");
    // A number key chooses the answer; Next keeps it; Back shows it again.
    // The shortcut works only with focus inside the wizard (WCAG 2.1.4): outside it nothing changes.
    await page.keyboard.press("2");
    await expect(page.getByRole("radio", { name: "Ministry or nonprofit", exact: true })).not.toBeChecked();
    await page.getByRole("heading", { level: 1 }).focus();
    await page.keyboard.press("2");
    await expect(page.getByRole("radio", { name: "Ministry or nonprofit", exact: true })).toBeChecked();
    await next(page);
    await expect(page.getByText("Step 2 of 3", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Ministry name")).toBeFocused();
    // Validation: empty, then too long; the message names the field and the step does not move on.
    await next(page);
    await expect(page.getByText("Enter a ministry name.", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Ministry name")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Step 2 of 3", { exact: true })).toBeVisible();
    await scan(page, "step2-name-error");
    await page.getByLabel("Ministry name").fill("   ");
    await next(page);
    await expect(page.getByText("Enter a ministry name.", { exact: true })).toBeVisible();
    await page.getByLabel("Ministry name").evaluate((input: HTMLInputElement) => input.removeAttribute("maxlength"));
    await page.getByLabel("Ministry name").fill("x".repeat(101));
    await next(page);
    await expect(page.getByText("Use 100 characters or fewer.", { exact: true })).toBeVisible();
    await page.getByLabel("Ministry name").fill("Grace Mission");
    await expect(page.getByText("Use 100 characters or fewer.", { exact: true })).toHaveCount(0);
    await scan(page, "step2-name");
    await next(page);
    await expect(page.getByRole("heading", { name: "What would you like to do first?", exact: true })).toBeVisible();
    await expect(page.getByText("Step 3 of 3", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Ministry name")).toHaveValue("Grace Mission");
    await next(page);
    await page.getByRole("radio", { name: "Run a community", exact: true }).check();
    await scan(page, "step3-goal");
    await page.getByRole("button", { name: "Create ministry", exact: true }).click();
    // The goal chooses where the new ministry opens: Run a community lands on Communities (the other goals are in the unit test).
    await expect(page).toHaveURL(/\/workspaces\/[^/]+\/communities$/);
    const ministry = await created(page, "Grace Mission");
    expect(ministry.audience).toBe("ministry_nonprofit");
    expect(ministry.role).toBe("owner");
    expect(page.url()).toContain(ministry.tenantId);
    // One owned ministry per account: the start page sends the owner to its Home, and the API refuses a second.
    await page.goto("/workspaces/new");
    await expect(page).toHaveURL(new RegExp(`/workspaces/${ministry.tenantId}/home$`));
    expect((await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Second ministry" } })).status()).toBe(409);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test("skipping the type creates a ministry with no type, and each type is recorded", async ({ browser }) => {
  test.setTimeout(300000);
  const cases = [["Skipped Ministry", null, null], ...types.map(([label, value]) => [`${label} Ministry`, label, value] as const)] as const;
  for (const [name, label, value] of cases) {
    const { context, page } = await freshAccount(browser);
    try {
      await page.goto("/workspaces/new");
      if (label) { await page.getByRole("radio", { name: label, exact: true }).check(); await next(page); }
      else await page.getByRole("button", { name: "Skip", exact: true }).click();
      await page.getByLabel("Ministry name").fill(name);
      await next(page);
      // The goal step can be skipped too: that creates the ministry straight away.
      if (value === "church") await page.getByRole("button", { name: "Skip", exact: true }).click();
      else await page.getByRole("button", { name: "Create ministry", exact: true }).click();
      await expect(page).toHaveURL(/\/workspaces\/[^/]+\/home$/);
      expect((await created(page, name)).audience).toBe(value);
    } finally { await context.close(); }
  }
});

test("a server refusal is shown on the step and keeps the answers", async ({ browser }) => {
  const { context, page } = await freshAccount(browser);
  try {
    await page.goto("/workspaces/new");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByLabel("Ministry name").fill("Refused Ministry");
    await next(page);
    await page.route("**/api/workspaces", (route) => route.request().method() === "POST" ? route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "You already own a ministry. Each account can own one ministry." }) }) : route.continue());
    await page.getByRole("button", { name: "Create ministry", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "You already own a ministry." })).toBeVisible();
    await expect(page).toHaveURL(/\/workspaces\/new$/);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Ministry name")).toHaveValue("Refused Ministry");
  } finally { await context.close(); }
});
