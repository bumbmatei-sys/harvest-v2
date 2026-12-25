import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The automatic message screen on a phone as drawn (docs/design/reference/social): four rows that open their own sheet, "Try it" and one main button.
// Fake provider and synthetic data only; sending stays hard-off.
const shots = process.env.AUTOMSG_SHOTS ?? "/tmp/auto-message-shots";
const releaseAfter = releaseSocialConnectionsAfterEach();
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1), hasTouch: true });

for (const scheme of ["light", "dark"] as const) test(`automatic message on a phone (${scheme}): set up, try, save, turn on, activity and leaving`, async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(shots, { recursive: true });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`, base = `/workspaces/${tenant}/social/auto-dm`;
  expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-instagram" } })).status()).toBe(201);

  const shot = async (name: string) => {
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} overflow`).toBe(true);
    await page.screenshot({ path: `${shots}/${name}-390-${scheme}.png`, animations: "disabled" });
  };
  const row = (id: string) => page.locator(`[data-rule-row="${id}"]`);
  const panel = page.locator("[data-rule-panel]");
  const done = async () => { await panel.getByRole("button", { name: "Done" }).click(); await expect(panel).toBeHidden(); };

  await page.goto(`${base}/new`);
  await expect(page.locator("[data-rule-row]")).toHaveCount(4);
  // A new message is not told off before anyone tried to create it.
  await expect(page.getByText("New automatic message")).toBeVisible();
  await expect(page.getByText(/to fix/)).toHaveCount(0);
  await expect(page.getByTestId("save-rule")).toHaveText("Create");
  await expect(page.getByTestId("save-rule")).toHaveAttribute("aria-disabled", "true");
  await page.getByTestId("save-rule").click({ force: true });
  await expect(page.getByText(/to fix/).first()).toBeVisible();
  await shot("new");

  await row("trigger").click();
  await panel.getByLabel("Message name").fill("Welcome message");
  await shot("when-sheet");
  const paint = await panel.getByRole("button", { name: "Done" }).evaluate((node) => getComputedStyle(node).backgroundColor + getComputedStyle(node, "::before").backgroundColor);
  expect(paint).not.toContain("rgb(23, 111, 230)");
  await done();
  await expect(row("trigger")).toContainText("Someone comments on any post");
  await row("match").click();
  await panel.getByRole("textbox", { name: "Keywords", exact: true }).fill("JOIN");
  await panel.getByRole("textbox", { name: "Keywords", exact: true }).press("Enter");
  await panel.getByRole("textbox", { name: "Keywords", exact: true }).fill("WELCOME");
  await panel.getByRole("textbox", { name: "Keywords", exact: true }).press("Enter");
  await done();
  await expect(row("match")).toContainText("JOIN, WELCOME");
  await row("response").click();
  await panel.getByLabel("Direct message", { exact: true }).fill("Hi! Here is how to visit us.");
  await panel.getByRole("button", { name: "Add quick reply" }).click();
  await panel.getByLabel("Quick reply 1", { exact: true }).fill("Plan my visit");
  await panel.getByRole("checkbox", { name: /only answers what the person asked/ }).check();
  await done();
  await expect(page.getByTestId("preview-dm")).toHaveText("Hi! Here is how to visit us.");
  await expect(row("limits")).toContainText("Once per person");
  await row("limits").click();
  await shot("limits-sheet");
  await done();

  // Try it: the sample is matched and sent only to the disposable test recipient.
  await page.getByTestId("open-test-mode").click();
  const drawer = page.getByTestId("test-mode-drawer");
  await drawer.getByLabel("Sample comment or message").fill("join");
  await drawer.getByRole("button", { name: "Check match" }).click();
  await expect(drawer.getByTestId("test-result")).toContainText("Matches");
  await page.keyboard.press("Escape"); await expect(drawer).toBeHidden();

  // Leaving with unsaved changes asks first.
  await page.getByTestId("phone-detail-back").click();
  await page.getByRole("button", { name: "Stay" }).click();

  await page.getByTestId("save-rule").click();
  await expect(page).toHaveURL(/\/social\/auto-dm\/[0-9a-f-]{36}$/);
  await expect(page.locator("[data-detail-subtitle]")).toHaveText("Off, saved");
  await expect(page.getByTestId("start-review")).toHaveText("Turn on");
  expect(await smallTouchTargets(page, { scope: "[data-phone-rule]", heightOnly: true })).toEqual([]);
  await expect(page.getByText("Created. It is off.")).toBeHidden({ timeout: 20_000 });
  await shot("saved");

  // Turning on goes through the same review as before.
  await page.getByTestId("start-review").click();
  const review = page.getByTestId("enable-review");
  await review.getByRole("checkbox", { name: "I have read the exact text above." }).check();
  await review.getByRole("button", { name: "Turn on" }).click();
  await expect(review).toHaveCount(0);
  await expect(page.locator("[data-detail-subtitle]")).toHaveText("On");
  await page.getByTestId("turn-off").click();
  await expect(page.locator("[data-detail-subtitle]")).toHaveText("Off, saved");
  // The toast sits over the top bar until it leaves.
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });

  // Activity is in the menu, and unsaved work is still there on the way back.
  await row("response").click();
  await panel.getByLabel("Direct message", { exact: true }).fill("Hi! Come and see us on Sunday.");
  await panel.getByRole("checkbox", { name: /only answers what the person asked/ }).check();
  await done();
  await expect(page.locator("[data-detail-subtitle]")).toHaveText("Off, not saved");
  // Turning a tablet across the desktop width keeps the unsaved words.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByTestId("step-response").getByLabel("Direct message", { exact: true })).toHaveValue("Hi! Come and see us on Sunday.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-rule-menu]").click();
  await page.getByTestId("rule-menu-activity").click();
  await expect(page.getByText("No activity yet")).toBeVisible();
  await page.locator("[data-rule-menu]").click();
  await page.getByTestId("rule-menu-settings").click();
  await expect(row("response")).toContainText("Come and see us");
  await page.locator("[data-rule-menu]").click();
  await page.getByTestId("rule-menu-discard").click();
  await expect(row("response")).toContainText("Here is how to visit us");

  await page.getByTestId("phone-detail-back").click();
  await expect(page).toHaveURL(new RegExp(`${base}$`));
});
