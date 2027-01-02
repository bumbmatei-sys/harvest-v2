import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings > Privacy > Personal data: a person asks a ministry to correct something, and it arrives in that ministry's Privacy requests (U10-07).
const expect = base.configure({ timeout: 60_000 });
test.use({ reducedMotion: "reduce", actionTimeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;

async function look(page: Page, name: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/${name}.png`, animations: "disabled" }); }
}

for (const [size, viewport] of [["phone", { width: 390, height: 844 }], ["computer", { width: 1280, height: 900 }]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`request a correction, ${size} ${scheme}`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      await signIn(page);
      const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
      await page.goto(`/workspaces/${tenant}/crm/people?settings=privacy/data`);
      const content = page.getByRole("dialog", { name: "Settings", exact: true }).locator("[data-settings-content]");
      await content.getByRole("button", { name: "Request a correction" }).click();
      const sheet = page.getByRole("dialog", { name: "Request a correction" });
      await expect(sheet.getByLabel("Ministry")).toHaveValue(tenant);
      // The person is told who gets what before they send.
      await expect(sheet.getByText("Your name and email go to the ministry with the request.")).toBeVisible();
      await sheet.getByLabel("What is wrong").fill("My surname is spelt Coster.");
      await sheet.getByLabel("What it should be").fill("Costa");
      // A save that fails keeps the words.
      await page.route("**/api/account/correction-requests", (route) => route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: "synthetic" } }) : route.fallback());
      await sheet.getByRole("button", { name: "Send", exact: true }).click();
      await expect(sheet.getByRole("alert")).toBeVisible();
      await expect(sheet.getByLabel("What is wrong")).toHaveValue("My surname is spelt Coster.");
      await page.unroute("**/api/account/correction-requests");
      await look(page, `correction-form-${size}-${scheme}`);
      let posted = 0;
      page.on("request", (request) => { if (request.method() === "POST" && request.url().endsWith("/api/account/correction-requests")) posted++; });
      await sheet.getByRole("button", { name: "Send", exact: true }).dblclick();
      await expect(content.getByRole("status").filter({ hasText: "Sent" })).toBeVisible();
      expect(posted).toBe(1);
      await look(page, `correction-sent-${size}-${scheme}`);
      // The own account's details open the profile settings instead.
      await content.getByRole("button", { name: "Change my account details" }).click();
      await expect(page).toHaveURL(/settings=profile/);
      // The ministry reads it in its Privacy requests, once.
      await page.goto(`/workspaces/${tenant}/crm/privacy-requests`);
      const rows = page.locator("[data-privacy-request]");
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText("@example");
      await rows.first().click();
      await expect(page.locator("[data-privacy-words]")).toContainText("My surname is spelt Coster.");
      await look(page, `correction-staff-${size}-${scheme}`);
    });
  }
}

test("signed out, nothing can be read or sent", async ({ page }) => {
  expect((await page.request.get("/api/account/correction-requests")).status()).toBe(401);
  expect((await page.request.post("/api/account/correction-requests", { headers: { origin }, data: {} })).status()).toBe(401);
});
