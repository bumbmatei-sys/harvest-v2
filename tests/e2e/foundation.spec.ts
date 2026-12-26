import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { expect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { settleForAxe } from "./helpers/settle";

test.beforeEach(async ({ context }, testInfo) => {
  // Keep real server rate limits independent across journeys, retries and repeats.
  const [a, b, c] = createHash("sha256").update(`${testInfo.testId}:${testInfo.workerIndex}:${testInfo.retry}:${testInfo.repeatEachIndex}`).digest();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
});

test("email code → session → workspace persistence → sign out", async ({ page, context, request }, testInfo) => {
  // This journey includes multiple axe runs, responsive screenshots and cold
  // development route compilation; its complete flow exceeds the 30s default.
  test.setTimeout(90_000);
  await page.goto("/workspaces");
  await expect(page).toHaveURL(/\/sign-in$/);
  expect((await request.post("/api/workspaces", { headers: { origin: "http://127.0.0.1:3100" }, data: { audience: "church", name: "Unauthorized" } })).status()).toBe(401);
  expect((await request.post("/api/auth/sign-in/email", { data: { email: "test@example.test", password: "unused" } })).status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Welcome to Harvest" })).toBeVisible();
  // The email field is disabled until the page has hydrated: scan the settled page, or axe measures a colour half way through a fade. Nothing in the axe
  // rules is relaxed. Continue waits for an email.
  await expect(page.getByLabel("Email address")).toBeEnabled();
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("sign-in.png"), fullPage: true });
  const email = `browser-${Date.now()}@example.test`;
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Six-digit code")).toBeVisible();
  const codeField = page.getByRole("textbox", { name: "Six-digit code", exact: true });
  const slots = page.locator('[data-slot="input-otp-slot"]');
  await expect(slots).toHaveCount(6);
  await expect(codeField).toHaveAttribute("inputmode", "numeric");
  await expect(codeField).toHaveAttribute("autocomplete", "one-time-code");
  await expect(codeField).toHaveAttribute("maxlength", "6");
  // No button on the code step: the sixth digit signs in on its own.
  await expect(page.getByRole("button", { name: /^Sign in/ })).toHaveCount(0);
  await codeField.click();
  await expect(codeField).toBeFocused();
  await codeField.pressSequentially("abc!");
  await expect(codeField).toHaveValue("");
  await codeField.pressSequentially("12345");
  await expect(codeField).toHaveValue("12345");
  await codeField.press("Backspace");
  await expect(codeField).toHaveValue("1234");
  // The sixth digit signs in by itself (decision G8): this guess is wrong, so the error shows without a click.
  await codeField.pressSequentially("56");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(codeField).toHaveValue("123456");
  // Clear the way a person does: focus (a disabled field loses it while the request runs), then Backspace. fill() is not a single keystroke here.
  await codeField.focus();
  for (let i = 0; i < 6; i += 1) await codeField.press("Backspace");
  await expect(codeField).toHaveValue("");
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("sign-in-code.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("sign-in-code-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    const mail = lines.map((line) => JSON.parse(line)).find((message) => message.to === email);
    code = mail?.text.match(/\b\d{6}\b/)?.[0] ?? ""; return code.length;
  }).toBe(6);
  const wrongCode = `${code[0] === "0" ? "1" : "0"}${code.slice(1)}`;
  await codeField.fill(wrongCode);
  await expect(codeField).toHaveAttribute("aria-invalid", "true");
  await expect(codeField).toHaveAttribute("aria-describedby", /sign-in-error/);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.locator('[data-slot="input-otp-slot"][aria-invalid="true"]')).toHaveCount(6);
  // The fields are disabled while the check runs; scan once they are back, or axe measures half-transparent boxes.
  await expect(codeField).toBeEnabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("sign-in-code-error.png"), fullPage: true });
  // Focus before clearing: InputOTP selects its last slot when focus returns.
  await codeField.focus();
  for (let i = 0; i < 6; i += 1) await codeField.press("Backspace");
  await expect(codeField).toHaveValue("");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((value) => navigator.clipboard.writeText(value), "abc!");
  await codeField.focus();
  await codeField.press("ControlOrMeta+V");
  await expect(codeField).toHaveValue("");
  await page.evaluate((value) => navigator.clipboard.writeText(value), code);
  await codeField.press("ControlOrMeta+V");
  await expect(codeField).toHaveValue(code);
  await expect(slots).toHaveText(code.split(""));
  // The pasted sixth digit signs in on its own (decision G8); a second click would send the same code again.
  // A brand-new account goes through account setup first (HC-08); wait for that redirect, then open the start page.
  await expect(page).toHaveURL(/\/account\/onboarding$/);
  await page.goto("/workspaces/new");
  await expect(page).toHaveURL(/\/workspaces\/new$/);
  await expect(page.getByRole("heading", { name: "What kind of ministry is this?", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("workspaces-empty.png"), fullPage: true });
  expect((await page.request.post("/api/workspaces", { headers: { origin: "https://untrusted.example.test" }, data: { audience: "church", name: "Forbidden origin" } })).status()).toBe(403);
  expect((await page.request.post("/api/workspaces", { headers: { origin: "http://127.0.0.1:3100" }, data: { audience: "church", name: "Injected", tenantId: "client-controlled" } })).status()).toBe(400);
  await page.getByRole("radio", { name: "Church", exact: true }).check();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Ministry name").fill("Browser workspace");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  // Before hydration the form button is disabled (50% opacity) and then fades in;
  // scan once it has settled, or axe measures a half-transparent button.
  const create = page.getByRole("button", { name: "Create ministry" });
  await expect(create).toBeEnabled();
  await expect.poll(() => create.evaluate((button) => getComputedStyle(button).opacity)).toBe("1");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Create ministry" }).click();
  // Creating a ministry opens its Home; a reload keeps the person there (the landing rule sends them back to it).
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/home$/);
  await page.reload();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/home$/);
  await page.screenshot({ path: testInfo.outputPath("workspaces-created.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("workspaces-mobile.png"), fullPage: true });
  // Home on a phone uses the phone shell: the account button is in its header, or behind the sidebar trigger on a narrower layout.
  const account = page.getByRole("button", { name: "Account menu", exact: true });
  if (!(await account.isVisible())) await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await account.click();
  await page.getByRole("menuitem", { name: "Sign out" }).or(page.getByRole("button", { name: "Sign out", exact: true })).click(); // desktop menu item, phone account sheet button
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/workspaces"); await expect(page).toHaveURL(/\/sign-in$/);
});

test("resend cooldown keeps the code usable and change email resets the step", async ({ page }) => {
  await page.goto("/sign-in");
  const email = `browser-options-${Date.now()}@example.test`;
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const codeField = page.getByRole("textbox", { name: "Six-digit code", exact: true });
  await expect(codeField).toBeVisible();
  // During the code step the email is shown as text, not as an editable field.
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  await codeField.fill("123456");
  // A new code can be asked for after a minute; until then the line says how long, and the typed code is kept.
  await expect(page.getByRole("button", { name: /^New code in \d+ s$/ })).toBeDisabled();
  await expect(codeField).toHaveValue("123456");
  await page.getByRole("button", { name: "Change email" }).click();
  await expect(codeField).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);
  await expect(page.getByLabel("Email address")).toBeEditable();
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
  // Asking again at once is refused by the server: the boxes still open, for a code already in the inbox.
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Too many codes for this email. Try again in");
  await expect(page.getByRole("main").getByRole("status")).toContainText(`Use the newest code in your inbox for ${email}`);
  await expect(codeField).toBeEditable();
  await page.getByRole("button", { name: "Change email" }).click();
  await expect(page.getByLabel("Email address")).toHaveValue(email);
});
