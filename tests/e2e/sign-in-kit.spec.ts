import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";

// The sign-in page on phone and desktop, in light and dark: the email step, the code step, Change email, the resend cooldown, the sixth digit signing
// in on its own, and the connection error. ADR 0002: no real email; the code is read from the test mailbox.
test.beforeEach(async ({ context }, testInfo) => {
  // The first send after a cold start compiles the route (about 5 s here); the whole journey can exceed the 30 s default.
  test.setTimeout(60_000);
  const [a, b, c] = createHash("sha256").update(`${testInfo.testId}:${testInfo.workerIndex}:${testInfo.retry}`).digest();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
});

const uniqueEmail = (label: string) => `browser-${label}-${Date.now()}-${randomUUID().slice(0, 8)}@example.test`;

async function mailedCode(email: string) {
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    const mail = lines.map((line) => JSON.parse(line)).find((message) => message.to === email);
    code = mail?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  return code;
}

const devices = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1280, height: 800 } },
] as const;

for (const device of devices) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${device.name}, ${colorScheme}`, () => {
      test.use({ viewport: device.viewport, colorScheme });

      test("requests a code, shows the code step with the email on one line, and Change email goes back", async ({ page }, testInfo) => {
        await page.goto("/sign-in");
        const email = uniqueEmail("request");
        await expect(page.getByRole("heading", { name: "Sign in to Harvest" })).toBeVisible();
        // The page follows the device theme; there is no Day/Night control.
        await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
        await expect(page.getByRole("button", { name: /day|night|theme/i })).toHaveCount(0);
        await page.getByLabel("Email address").fill(email);
        await page.screenshot({ path: testInfo.outputPath(`${device.name}-${colorScheme}-email-step.png`), fullPage: true });
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        await page.getByRole("button", { name: "Send sign-in code" }).click();
        await expect(page.getByRole("textbox", { name: "Six-digit code", exact: true })).toBeVisible({ timeout: 20_000 });
        await expect(page.getByText("Code sent to", { exact: false })).toContainText(email);
        // The email is shown, not edited, during the code step.
        await expect(page.getByLabel("Email address")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
        await expect(page.getByRole("button", { name: "Resend code" })).toBeEnabled();
        await expect(page.locator('[data-slot="input-otp-slot"]')).toHaveCount(6);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`${device.name}-${colorScheme}-code-step.png`), fullPage: true });
        await page.getByRole("button", { name: "Change email" }).click();
        await expect(page.getByLabel("Email address")).toHaveValue(email);
        await expect(page.getByRole("textbox", { name: "Six-digit code", exact: true })).toHaveCount(0);
        await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);
      });

      test("the sixth digit signs in on its own; a wrong code shows the error without a click", async ({ page }) => {
        test.setTimeout(60_000);
        await page.goto("/sign-in");
        const email = uniqueEmail("autosubmit");
        await page.getByLabel("Email address").fill(email);
        await page.getByRole("button", { name: "Send sign-in code" }).click();
        const codeField = page.getByRole("textbox", { name: "Six-digit code", exact: true });
        await expect(codeField).toBeVisible({ timeout: 20_000 });
        const code = await mailedCode(email);
        const wrong = `${code[0] === "0" ? "1" : "0"}${code.slice(1)}`;
        await codeField.pressSequentially(wrong.slice(0, 5));
        // Five digits do not submit.
        await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
        await codeField.pressSequentially(wrong.slice(5));
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
        await expect(codeField).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
        await codeField.focus();
        for (let i = 0; i < 6; i += 1) await codeField.press("Backspace");
        await codeField.pressSequentially(code);
        // A fresh account has no ministry: sign-in goes to "/" and the landing rule sends it to account setup (17 Dec 2026).
        await expect(page).toHaveURL(/\/account\/onboarding$/);
      });

      test("resend inside the 60-second cooldown keeps the code and says to wait", async ({ page }) => {
        await page.goto("/sign-in");
        const email = uniqueEmail("cooldown");
        await page.getByLabel("Email address").fill(email);
        await page.getByRole("button", { name: "Send sign-in code" }).click();
        const codeField = page.getByRole("textbox", { name: "Six-digit code", exact: true });
        await expect(codeField).toBeVisible({ timeout: 20_000 });
        await codeField.pressSequentially("12345");
        await page.getByRole("button", { name: "Resend code" }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("Please wait before requesting another code");
        await expect(codeField).toHaveValue("12345");
        await expect(codeField).toHaveAttribute("aria-invalid", "false");
      });

      test("an unreachable server keeps the email and shows the connection message, then a retry works", async ({ page }) => {
        await page.goto("/sign-in");
        const email = uniqueEmail("offline");
        await page.getByLabel("Email address").fill(email);
        // The request never reaches the server, so no rate-limit slot is used.
        await page.route("**/email-otp/send-verification-otp", (route) => route.abort());
        await page.getByRole("button", { name: "Send sign-in code" }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not connect. Please try again.");
        await expect(page.getByLabel("Email address")).toHaveValue(email);
        await expect(page.getByRole("textbox", { name: "Six-digit code", exact: true })).toHaveCount(0);
        await page.unroute("**/email-otp/send-verification-otp");
        await page.getByRole("button", { name: "Send sign-in code" }).click();
        await expect(page.getByRole("textbox", { name: "Six-digit code", exact: true })).toBeVisible({ timeout: 20_000 });
      });

      if (device.name === "phone") {
        test("phone controls are at least 44px and nothing scrolls sideways", async ({ page }) => {
          await page.goto("/sign-in");
          const email = page.getByLabel("Email address");
          await expect(email).toBeEnabled();
          const send = page.getByRole("button", { name: "Send sign-in code" });
          for (const locator of [email, send]) expect((await locator.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
          await email.fill(uniqueEmail("phone"));
          await send.click();
          await expect(page.getByRole("textbox", { name: "Six-digit code", exact: true })).toBeVisible({ timeout: 20_000 });
          const slot = page.locator('[data-slot="input-otp-slot"]').first();
          const changeButton = page.getByRole("button", { name: "Change email" });
          const resend = page.getByRole("button", { name: "Resend code" });
          for (const locator of [slot, changeButton, resend, page.getByRole("button", { name: "Sign in", exact: true })]) {
            const box = await locator.boundingBox();
            expect(box?.height ?? 0, "height").toBeGreaterThanOrEqual(44);
          }
          expect((await slot.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        });
      }
    });
  }
}
