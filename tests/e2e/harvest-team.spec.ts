import { createHash, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { createOTP } from "@better-auth/utils/otp";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The Harvest team's second check: set it up, pass it in a new session, and the neutral 404 for everyone else. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
const shots = process.env.TEAM_SHOTS;

async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [width, height] of [[390, 844], [820, 1100], [1024, 800], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (shots) await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
const fromBase32 = (value: string) => {
  const bits = [...value].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  return new Uint8Array(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
};

test("the team area says nothing to anyone else and asks a member to set up the check first", async ({ page }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  const email = `team-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  // Nothing says the area exists to someone who is not on the team.
  expect((await page.goto("/platform/check"))?.status()).toBe(404);
  expect((await page.request.get("/api/platform/second-check")).status()).toBe(404);

  const admin = await discoverAdmin();
  const user = (await admin.q<{ id: string }>("select id from users where email = $1", [email]))[0]!.id;
  await admin.q("select public.platform_staff_grant($1, 'admin', 'e2e ops')", [user]);
  await page.goto("/platform");
  await expect(page).toHaveURL(/\/platform\/check\?next=%2Fplatform$/);
  await expect(page.getByRole("heading", { name: "Protect your team account" })).toBeVisible();
  await look(page, "setup");
  // Browsers allow no passkey on an IP address, which the test server is: the screen says so and offers the app. The passkey ceremony is in platform-second-check.test.ts.
  await page.getByRole("button", { name: "Set it up" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No passkey was added" })).toBeVisible();
  expect(errors).toEqual([]);
  await admin.end();
});

test("a team member sets up an authenticator app, sees the recovery codes once and passes in a new session", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const email = `team-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const admin = await discoverAdmin();
  const user = (await admin.q<{ id: string }>("select id from users where email = $1", [email]))[0]!.id;
  await admin.q("select public.platform_staff_grant($1, 'helper', 'e2e ops')", [user]);
  await page.goto("/platform/check?next=https://example.invalid");
  await page.getByRole("button", { name: "Use an authenticator app" }).click();
  const secret = (await page.locator("[data-setup-key]").textContent())!;
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("[data-setup-qr] svg")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-setup-qr]")).toBeHidden();
  await look(page, "app");
  const otp = createOTP(fromBase32(secret), { digits: 6, period: 30 }), step = () => Math.floor(Date.now() / 30_000);
  await page.getByLabel("6-digit code").fill(await otp.hotp(step() - 1));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
  await expect(page.locator("[data-recovery-codes] li")).toHaveCount(10);
  await look(page, "codes");
  await page.getByRole("button", { name: "I saved them" }).click();
  // Only a Harvest team address is followed.
  await expect(page).toHaveURL(/\/platform\/[a-z-]+$/);
  await admin.q("select set_config('app.platform_staff', 'on', false)");
  await admin.q("delete from platform_second_checks where user_id = $1", [user]);
  await page.goto("/platform");
  await expect(page.getByRole("heading", { name: "One more check" })).toBeVisible();
  await look(page, "lock");
  await page.getByRole("button", { name: "Use a code" }).click();
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "didn’t work" })).toBeVisible();
  await page.getByLabel("6-digit code").fill(await otp.hotp(step()));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/platform\/[a-z-]+$/);
  await admin.end();
});

test("an invited person joins from the link and goes on to set up the check", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const admin = await discoverAdmin();
  const ownerEmail = `team-${randomUUID()}@example.invalid`, email = `team-${randomUUID()}@example.invalid`;
  await signIn(page, ownerEmail);
  const owner = (await admin.q<{ id: string }>("select id from users where email = $1", [ownerEmail]))[0]!.id;
  await admin.q("select public.platform_staff_grant($1, 'owner', 'e2e ops')", [owner]);
  const token = randomUUID().replaceAll("-", "");
  await admin.q("select set_config('app.platform_staff', 'on', false)");
  await admin.q("insert into platform_invitations(email, role, token_hash, invited_by, expires_at) values ($1, 'helper', $2, $3, now() + interval '7 days')",
    [email, createHash("sha256").update(token).digest("hex"), owner]);
  await page.context().clearCookies();
  await signIn(page, email);
  await page.goto(`/platform/join?invite=${token}`);
  await expect(page.getByRole("heading", { name: "Join the Harvest team" })).toBeVisible();
  await look(page, "join");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByRole("heading", { name: "Protect your team account" })).toBeVisible();
  // Used once.
  await page.goto(`/platform/join?invite=${token}`);
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "can’t be used" })).toBeVisible();
  await admin.end();
});
