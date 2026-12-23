import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Harvest staff review of ministry reading plans: a neutral 404 for everyone else, reject with a reason, approve, and take down. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.PLAN_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    for (const [width, height] of [[390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect.soft((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${mode} scrolls sideways`).toBe(true);
      await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
    }
  }
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("reading plan review: neutral 404, reject, approve and take down", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const admin = await discoverAdmin(), run = randomUUID().slice(0, 8);
  const seed = async (title: string) => {
    const owner = randomUUID();
    await admin.q("insert into users (id, name, email) values ($1, 'Synthetic Author', $2)", [owner, `${owner}@example.test`]);
    await admin.q("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic Fellowship', $2)", [owner, owner]);
    const draft = JSON.stringify({ title, description: "Two short readings.", days: [{ passages: [{ book: "JHN", chapter: 1 }] }, { passages: [{ book: "PSA", chapter: 117 }] }] });
    return (await admin.q<{ id: string }>("insert into reading_plans (tenant_id, draft, status) values ($1, $2, 'submitted') returning id", [owner, draft]))[0].id;
  };
  const state = async (id: string) => (await admin.q<{ status: string }>("select status from reading_plans where id = $1", [id]))[0].status;
  const approveTitle = `Walk with John ${run}`, rejectTitle = `Unfinished plan ${run}`;
  const approved = await seed(approveTitle), rejected = await seed(rejectTitle);

  expect((await page.goto("/platform/reading-plans"))?.status()).toBe(404);
  const email = await signIn(page);
  expect((await page.goto("/platform/reading-plans"))?.status()).toBe(404);
  expect((await page.request.get("/api/platform/reading-plans")).status()).toBe(404);
  await admin.grantStaff(email, "reviewer");

  await page.goto("/platform/reading-plans");
  await expect(page.getByText("Reading plan review", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: `Review ${approveTitle}` })).toBeVisible();
  await audit(page, "plan-review-pending");

  // Rejecting needs a reason.
  await page.getByRole("button", { name: `Review ${rejectTitle}` }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(sheet.getByText("Write a reason.")).toBeVisible();
  await sheet.getByLabel("Reason (shown to the ministry)").fill("The second day has no note yet.");
  await sheet.getByRole("button", { name: "Reject", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "The plan was rejected." })).toBeVisible();
  expect(await state(rejected)).toBe("rejected");

  await page.getByRole("button", { name: `Review ${approveTitle}` }).click();
  await expect(sheet).toContainText("John 1");
  await audit(page, "plan-review-open");
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("status").filter({ hasText: "The plan is published." })).toBeVisible();
  expect(await state(approved)).toBe("approved");

  // Take down: the published plan leaves the app.
  await page.getByRole("tab", { name: "Published" }).click();
  await page.getByRole("button", { name: `Review ${approveTitle}` }).click();
  await sheet.getByLabel("Reason (shown to the ministry)").fill("Reported by readers.");
  await sheet.getByRole("button", { name: "Take down" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Take down" }).click();
  await expect(page.getByRole("status").filter({ hasText: "The plan was taken down." })).toBeVisible();
  await expect(page.getByRole("button", { name: `Review ${approveTitle}` })).toHaveCount(0);
  expect(await state(approved)).toBe("suspended");
  expect((await page.goto(`/bible/plans/${approved}`))?.status()).toBe(404);
  await admin.end();
});
