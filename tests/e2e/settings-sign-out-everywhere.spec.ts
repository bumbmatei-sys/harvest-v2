import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Settings → Account → Sign out everywhere (founder, 11 Dec 2026): the same person signed in on two browsers; confirming on one ends both
// sessions and goes to the sign-in page. At 390 (the phone Settings list) and 1280 (the desktop Account section), light and dark, with axe.
// Synthetic accounts on the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const headers = { origin };
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const signedIn = async (page: Page) => (await (await page.request.get("/api/auth/get-session")).json()) !== null;

/** A second session for the same email: this disposable fixture's OTP cooldown clock is moved back, then the newest code is used. */
async function signInAgain(page: Page, email: string) {
  const { Pool } = await import("pg");
  const url = (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.database`, "utf8")).trim();
  if (!new URL(url).pathname.startsWith("/harvest_test_")) throw new Error("LOCAL_FIXTURE_REQUIRED");
  const clock = new Pool({ connectionString: url, max: 1 });
  try { await clock.query("update otp_cooldowns set sent_at = now() - interval '61 seconds' where email = $1", [email]); } finally { await clock.end(); }
  const before = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8")).trim().split("\n").length;
  expect((await page.request.post("/api/auth/email-otp/send-verification-otp", { headers, data: { email, type: "sign-in" } })).status()).toBe(200);
  let code = "";
  await expect.poll(async () => {
    const mails = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8")).trim().split("\n").slice(before).map((line) => JSON.parse(line) as { to: string; text: string });
    code = mails.filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  expect((await page.request.post("/api/auth/sign-in/email-otp", { headers, data: { email, otp: code } })).status()).toBe(200);
}

async function audit(page: Page, phone: boolean) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-settings-dialog]", heightOnly: true }), `${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} axe`).toEqual([]);
  }
}

for (const [label, width, height] of [["phone", 390, 844], ["desktop", 1280, 900]] as const) {
  test(`sign out everywhere ends every session (${label})`, async ({ browser }) => {
    test.setTimeout(240_000);
    const phone = label === "phone";
    const first = await browser.newContext({ baseURL: origin, viewport: { width, height }, reducedMotion: "reduce" }), page = await first.newPage();
    const second = await browser.newContext({ baseURL: origin, viewport: { width, height }, reducedMotion: "reduce" }), other = await second.newPage();
    try {
      const email = await signIn(page);
      await signInAgain(other, email);
      const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
      expect(await signedIn(page)).toBe(true);
      expect(await signedIn(other)).toBe(true);

      await page.goto(`/workspaces/${tenant}/crm/people?settings=${phone ? "home" : "account"}`);
      await expect(page.locator("[data-hydrated=true]")).toBeVisible();
      const row = settings(page).locator('[data-settings-row="sign-out-everywhere"]');
      await expect(row).toBeVisible();
      await expect(row).toHaveText("Sign out everywhere");
      if (phone) {
        // Right under Sign out, in the Account group.
        const ids = await settings(page).locator('[data-settings-group="account"] [data-settings-row]').evaluateAll((rows) => rows.map((el) => el.getAttribute("data-settings-row")));
        expect(ids.indexOf("sign-out-everywhere")).toBe(ids.indexOf("sign-out") + 1);
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await audit(page, phone);

      // Cancel keeps both sessions.
      await row.click();
      const confirm = page.getByRole("alertdialog", { name: "Sign out on every device?" });
      await expect(confirm).toBeVisible();
      await audit(page, phone);
      await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(confirm).toBeHidden();
      expect(await signedIn(other)).toBe(true);

      // A failed request keeps the person where they are, with an error.
      await page.route("**/api/auth/revoke-sessions", (route) => route.fulfill({ status: 500, json: { error: "unavailable" } }));
      await row.click();
      await confirm.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(confirm.getByRole("alert")).toHaveText("Couldn’t sign out everywhere. Try again.");
      await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/`));
      expect(await signedIn(page)).toBe(true);
      expect(await signedIn(other)).toBe(true);
      await page.unroute("**/api/auth/revoke-sessions");

      await confirm.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page).toHaveURL(/\/sign-in/);
      expect(await signedIn(page)).toBe(false);
      expect(await signedIn(other)).toBe(false);
      await other.goto(`/workspaces/${tenant}/crm/people`);
      await expect(other).toHaveURL(/\/sign-in/);
    } finally { await first.close(); await second.close(); }
  });
}
