import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The ministry's reading plan editor (U04-06): write a plan, pick passages with the Bible's picker, send it for review, and be offered Withdraw
// before deleting a plan people follow. Synthetic data only; screenshots go to audit-shots/.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const dir = process.env.PLAN_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${mode} scrolls sideways`).toBe(true);
    await page.screenshot({ caret: "initial", path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

async function query(sql: string, values: unknown[]) {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { return (await admin.query(sql, values)).rows; } finally { await admin.end(); }
}

test("reading plan editor: write, pick passages, send for review, withdraw instead of deleting", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await signIn(page);
  const created = await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Synthetic Fellowship" } });
  const tenant = (await created.json()).tenantId as string;

  await page.goto(`/workspaces/${tenant}/reading-plans`);
  await expect(page.getByRole("heading", { name: "No reading plans yet" })).toBeVisible();
  await audit(page, "plan-admin-empty");
  await page.getByRole("link", { name: "New plan" }).first().click();
  await expect(page).toHaveURL(/\/reading-plans\/new$/);

  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Add a name and a passage to every day." })).toBeVisible();
  await page.getByLabel("Name").fill("Walk with John");
  await page.getByLabel("Description").fill("A week in the Gospel of John.");
  // Up to three topics; the fourth is not offered.
  for (const topic of ["Hope", "Love", "Faith"]) await page.getByRole("button", { name: topic, exact: true }).click();
  await expect(page.getByRole("button", { name: "Peace", exact: true })).toBeDisabled();
  await page.locator('[data-plan-day="1"]').click();
  await page.getByRole("button", { name: "Add passage" }).click();
  await expect(page.locator("[data-book-picker]")).toBeVisible();
  await expect(page.locator('[data-book="JHN"]')).toBeVisible();
  await audit(page, "plan-admin-books", '[data-slot="phone-sheet"]');
  await page.locator('[data-book="JHN"]').click();
  await page.getByRole("button", { name: "John 1", exact: true }).click();
  await page.getByRole("group", { name: "John 1" }).getByLabel("From verse").fill("1");
  await page.getByRole("group", { name: "John 1" }).getByLabel("To verse").fill("14");
  await page.getByLabel("Devotional title").fill("The Word");
  await page.getByLabel("Devotional", { exact: true }).fill("Begin with the Word.");
  await audit(page, "plan-admin-day", '[data-slot="phone-sheet"]');
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator('[data-plan-day="1"]')).toContainText("John 1:1");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).not.toHaveURL(/\/new$/);
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  // A cover is uploaded, checked and put on the draft; readers see it only once the plan is approved.
  const savedId = page.url().split("/").pop()!;
  await expect(page.locator('input[type="file"]')).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({ name: "cover.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await expect(page.getByTestId("cover-image")).toBeVisible();
  expect((await page.request.get(`/api/reading-plans/${savedId}/cover`, { maxRedirects: 0 })).status()).toBe(404);
  expect((await page.request.get(`/api/reading-plans/${savedId}/cover?draft=1`, { maxRedirects: 0 })).status()).toBe(302);
  await audit(page, "plan-admin-editor");

  // What is typed while a save is running stays on screen, and "Send for review" never sends an older text than that.
  let release = () => {}, holding = true;
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`**/reading-plans/${savedId}`, async (route) => { if (holding && route.request().method() === "PUT") { holding = false; await held; } await route.continue(); });
  await page.getByLabel("Description").fill("Sent with the first save.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await page.getByLabel("Description").fill("Typed while the save was running.");
  release();
  await expect(page.getByText("Waiting for review", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue("Typed while the save was running.");
  expect((await query("select draft->>'description' as text, status from reading_plans where id = $1", [savedId]))[0]).toEqual({ text: "Typed while the save was running.", status: "submitted" });
  await expect(page.getByText("Waiting for review", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send for review" })).toHaveCount(0);

  // Days can be copied and moved from each day's menu.
  await page.getByRole("button", { name: "Day 1 options" }).click();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.locator("[data-plan-day]")).toHaveCount(2);
  await page.getByRole("button", { name: "Day 2 options" }).click();
  await audit(page, "plan-admin-day-menu", '[data-slot="phone-sheet"]');
  await page.getByRole("button", { name: "Remove day" }).click();
  await expect(page.locator("[data-plan-day]")).toHaveCount(1);

  // Approved and followed by someone: deleting offers Withdraw as the main choice.
  const planId = page.url().split("/").pop()!;
  await query("update reading_plans set status = 'approved', published = draft, version = version + 1 where id = $1", [planId]);
  await query("insert into users (id, name, email) values ($1, 'Synthetic Reader', $2) on conflict do nothing", [`reader-${planId}`, `reader-${planId}@example.test`]);
  await query("insert into personal_reading_plans (user_id, plan_id) values ($1, $2)", [`reader-${planId}`, planId]);
  await page.reload();
  // Below five the ministry is told no number.
  await expect(page.getByText("A few followers")).toBeVisible();

  // A change to the published plan, saved, can still be sent after a reload.
  await expect(page.getByRole("button", { name: "Send for review" })).toHaveCount(0);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await page.getByLabel("Description").fill("A week in John, revised.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
  await expect(page.getByText("Changes not sent yet")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Changes not sent yet")).toBeVisible();
  await audit(page, "plan-admin-unsent");

  // On a wide screen the days are on the left and the open day on the right.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("[data-plan-day-panel]")).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft((await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id), `1440 ${mode} axe`).toEqual([]);
    await page.screenshot({ caret: "initial", path: `${dir}/plan-admin-editor-1440-${mode}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Waiting for review", { exact: true })).toBeVisible();
  await query("update reading_plans set status = 'approved', published = draft, version = version + 1 where id = $1", [planId]);
  await page.reload();
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Delete plan" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("A few people follow this plan");
  await audit(page, "plan-admin-delete", '[role="alertdialog"]');
  await page.getByRole("button", { name: "Withdraw instead" }).click();
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.goto(`/workspaces/${tenant}/reading-plans`);
  await expect(page.getByRole("link", { name: /Walk with John/ })).toBeVisible();
  await audit(page, "plan-admin-list");
  // The count line sits below the header band, not on its edge.
  const count = await page.locator("[data-phone-count]").boundingBox(), search = await page.getByRole("searchbox", { name: "Search plans" }).boundingBox();
  expect(count!.y).toBeGreaterThan(search!.y + search!.height);
});
