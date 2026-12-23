import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Create on desktop (founder, 22 Dec 2026): the same forms as the phone's, in the shared dialog or the right side sheet, never a bottom sheet.
// Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the Create sheet rows ship with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await page.waitForTimeout(300);
    const result = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/desk-${name}-${width}-${mode}.png`, caret: "initial" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

for (const width of [1280, 1440]) {
  test(`Desktop Create at ${width}: short forms in the dialog, long ones at the right side, saving the same way`, async ({ page }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Daniel Grant" } });
    const open = async (kind: string) => {
      await page.goto(`/workspaces/${tenant}/home`);
      const create = page.locator("[data-sidebar-create]");
      await expect.poll(() => create.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
      await create.click();
      // The Project row keeps its registry id.
      await page.locator(`[data-create-kind="${kind === "project" ? "campaign" : kind}"]`).click();
      const form = page.locator(`[data-quick-create="${kind}"]`);
      await expect(form).toBeVisible();
      return form;
    };
    // Where it sits: a long form touches the right edge and the full height; a short one is centred and clear of both.
    const place = async (form: ReturnType<Page["locator"]>) => { await page.waitForTimeout(400); const box = (await form.boundingBox())!; return { right: Math.round(width - box.x - box.width), height: Math.round(box.height), left: Math.round(box.x) }; };

    for (const kind of ["gift", "event", "community", "task", "fundraiser", "person", "expense", "project", "document"]) {
      const form = await open(kind);
      const at = await place(form);
      expect(at.right, kind).toBe(0);
      expect(at.height, kind).toBe(900);
      await audit(page, kind, width);
    }
    for (const kind of ["reminder", "followUp", "course", "invite"]) {
      // The phone-only rows are offered on desktop too.
      const form = await open(kind);
      const at = await place(form);
      expect(Math.abs(at.right - at.left), kind).toBeLessThan(2);
      expect(at.height, kind).toBeLessThan(900);
      await audit(page, kind, width);
    }
    // A turned iPad: the form keeps the container it opened in, with the typed text.
    const typed = await open("task");
    await typed.getByLabel("Title").fill("Typed before turning");
    await page.setViewportSize({ width: 900, height: 900 });
    await expect(typed.getByLabel("Title")).toHaveValue("Typed before turning");
    await page.setViewportSize({ width, height: 900 });
    await expect(typed.getByLabel("Title")).toHaveValue("Typed before turning");
    // Same validation and the same save.
    const task = await open("task");
    await task.getByRole("button", { name: "Create task" }).click();
    await expect(task).toBeVisible();
    await task.getByLabel("Title").fill("Book the hall");
    await task.getByRole("button", { name: "Create task" }).click();
    await expect(task).toBeHidden();
    // Person, Expense and Project save in place too.
    const project = await open("project");
    await project.getByLabel("Title").fill("Summer mission");
    await project.getByRole("button", { name: "Create project" }).click();
    await page.waitForURL(/\/campaigns\/[0-9a-f-]{36}$/);
    const expense = await open("expense");
    await expense.getByLabel("Amount").fill("12.50");
    await expense.getByLabel("Category").fill("Printing");
    await expense.getByRole("button", { name: "Add" }).click();
    await expect(expense).toBeHidden();
    const doc = await open("document");
    await doc.getByLabel("Title").fill("Volunteer handbook");
    await doc.getByLabel("Details").fill("Welcome to the team.");
    await doc.getByRole("button", { name: "Create document" }).click();
    await page.waitForURL(/\/docs\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Welcome to the team.")).toBeVisible();
    const person = await open("person");
    await person.getByLabel("Full name").fill("Synthetic Created Person");
    await person.getByRole("button", { name: "Save person" }).click();
    await page.waitForURL(/\/crm\/people\/[0-9a-f-]{36}$/);
  });
}
