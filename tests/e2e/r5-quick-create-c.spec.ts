import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// Quick create C (navigation reference `form()`): New message opens in place from the phone Create sheet and sends a private message through the communities' own direct messages.
// The row exists only when the member belongs to a community with chat and member direct messages on. Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the Create sheet rows ship with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function person(page: Page, name: string) {
  await signIn(page, `qcc-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "[role=dialog]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Quick create: New message is offered only with a community, and sends an in-app private message", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;

  // No community yet: there is nobody to message, so no row.
  await page.goto(`/workspaces/${tenant}/home`);
  await page.locator("[data-phone-create]").click();
  await expect(page.locator('[data-create-kind="note"]')).toBeVisible();
  await expect(page.locator('[data-create-kind="message"]')).toHaveCount(0);
  await page.keyboard.press("Escape");

  const slug = `qcc-${randomUUID().slice(0, 8)}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const ruth = await context.newPage();
    await person(ruth, "Ruth Lane");
    expect((await ruth.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);

    await page.goto(`/workspaces/${tenant}/home`);
    await page.locator("[data-phone-create]").click();
    await page.locator('[data-create-kind="message"]').click();
    const sheet = page.getByRole("dialog");
    await expect(page).toHaveURL(/\/home/);
    await sheet.getByLabel("To").fill("Ruth");
    await sheet.getByRole("button", { name: "Ruth Lane" }).click();
    await sheet.getByLabel("Message").fill("Looking forward to Sunday!");
    await audit(page, "quick-message");
    await sheet.getByRole("button", { name: "Send" }).click();
    await expect(sheet.getByText("Message sent to Ruth Lane")).toBeVisible();
    await audit(page, "quick-message-done");
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();

    // The recipient has the conversation, in the communities' own direct messages.
    const list = JSON.stringify(await (await ruth.request.get(`/api/communities/${slug}/chat/dms`)).json());
    expect(list).toContain("Looking forward to Sunday!");
  } finally { await context.close(); }
});
