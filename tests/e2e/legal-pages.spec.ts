import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The legal texts (U13-09). CI runs with the switch off, as production and staging; `HARVEST_LEGAL_PAGES=enabled` on the command runs the drafts' side.
const expect = check.configure({ timeout: 30_000 });
const on = process.env.HARVEST_LEGAL_PAGES === "enabled";
const shots = process.env.LEGAL_SHOTS ?? "audit-shots/legal";
const headers = { origin };
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

async function shot(page: Page, name: string) {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    for (const mode of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`).toBe(true);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("the legal drafts show only while their switch is on, and are asked about once", async ({ page }) => {
  test.setTimeout(480_000);
  await mkdir(shots, { recursive: true });
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
  if (!on) {
    await expect(page.locator("[data-legal-sign-up]")).toHaveCount(0);
    for (const id of ["terms", "privacy", "guidelines"]) expect((await page.request.get(`/legal/${id}`)).status(), id).toBe(404);
    await signIn(page, `legal-off-${randomUUID()}@example.invalid`);
    await page.goto("/account/welcome");
    await expect(page.locator("[data-legal-prompt]")).toHaveCount(0);
    expect((await page.request.post("/api/account/legal", { headers })).status()).toBe(404);
    return;
  }
  await expect(page.locator("[data-legal-sign-up]")).toContainText("18 or older");
  await shot(page, "sign-up");
  for (const [id, title] of [["terms", "Terms of service"], ["privacy", "Privacy policy"], ["guidelines", "Community guidelines"]] as const) {
    await page.goto(`/legal/${id}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeAttached();
    await shot(page, id);
  }
  expect((await page.request.get("/legal/other")).status()).toBe(404);
  // A new account agreed by signing up: nothing is asked.
  const email = `legal-on-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  await page.goto("/account/welcome");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-legal-prompt]")).toHaveCount(0);
  // Someone from before the texts, or a new version: asked once, over the page they were on.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("delete from legal_acceptances where user_id = (select id from users where email = $1)", [email]); } finally { await admin.end(); }
  const prompt = page.locator("[data-legal-prompt]");
  // Never in the middle of the first steps; asked once they are done.
  await page.goto("/account/welcome");
  await expect(page.getByRole("heading", { name: "Tell us who you are" })).toBeVisible();
  await expect(prompt).toHaveCount(0);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "skip" } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("listitem")).toHaveCount(3);
  // It must be answered: there is no close button, and Escape leaves it there.
  await expect(prompt.getByRole("button")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(prompt).toBeVisible();
  await shot(page, "ask");
  // Their own data and deletion stay reachable without agreeing.
  await page.goto("/account/delete");
  await page.waitForLoadState("networkidle");
  await expect(prompt).toHaveCount(0);
  await page.goto("/account/welcome");
  await expect(prompt).toBeVisible();
  const before = page.url();
  await prompt.getByRole("button", { name: "I agree" }).click();
  await expect(prompt).toHaveCount(0);
  expect(page.url()).toBe(before);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(prompt).toHaveCount(0);
  // Only one text to agree to: only that row.
  const later = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await later.connect();
  try { await later.query("delete from legal_acceptances where document = 'privacy' and user_id = (select id from users where email = $1)", [email]); } finally { await later.end(); }
  await page.reload();
  await expect(prompt.getByRole("listitem")).toHaveCount(1);
  await expect(prompt.getByRole("link", { name: "Privacy" })).toBeVisible();
  await shot(page, "ask-one");
  await prompt.getByRole("button", { name: "I agree" }).click();
  await expect(prompt).toHaveCount(0);
  // Settings and Help lead to the texts.
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people?settings=help`);
  await expect(page.getByRole("link", { name: /^Privacy/ })).toBeVisible();
});
