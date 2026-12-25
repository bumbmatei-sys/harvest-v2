import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";

// Sign-in: no false wrong-code flash. On a phone the sixth digit can be reported twice and the keyboard's Go key submits the form as well; the second check of a
// code that was just used used to fail and show the wrong-code error for a moment before the redirect. Exactly one check is sent and no alert ever appears.
// The duplicates are made in one synchronous step, and the check request is held for a second, so they reproduce the phone case on any machine.
test.beforeEach(async ({ context }, testInfo) => {
  test.setTimeout(90_000);
  const [a, b, c] = createHash("sha256").update(`${testInfo.testId}:${testInfo.workerIndex}:${testInfo.retry}`).digest();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
});

async function mailedCode(email: string) {
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).find((mail) => mail.to === email)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  return code;
}

async function openCodeStep(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  const email = `browser-double-${Date.now()}-${randomUUID().slice(0, 8)}@example.test`;
  // Record every alert that is ever added to the page, even for a frame, from before the page's own scripts run. sessionStorage survives the redirect.
  await page.addInitScript(() => {
    const keep = (text: string) => sessionStorage.setItem("alerts", JSON.stringify([...JSON.parse(sessionStorage.getItem("alerts") ?? "[]"), text]));
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        for (const alert of [node, ...node.querySelectorAll("[role=alert]")]) if (alert.getAttribute("role") === "alert") keep(alert.textContent ?? "");
      }
    }).observe(document, { childList: true, subtree: true });
  });
  // The check request is held for a second, so the page is still waiting for it when a duplicate arrives (the slow network of a phone, made repeatable).
  await page.route("**/api/auth/sign-in/email-otp", async (route) => { await new Promise((resolve) => setTimeout(resolve, 1_000)); await route.continue(); });
  const checks: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/api/auth/sign-in/email-otp")) checks.push(request.url()); });
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const field = page.getByRole("textbox", { name: "Six-digit code", exact: true });
  await expect(field).toBeVisible({ timeout: 20_000 });
  return { field, code: await mailedCode(email), checks };
}

async function expectSignedInWithoutFlash(page: Page, checks: string[]) {
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 });
  await page.waitForLoadState("load");
  expect(checks, "check requests sent").toHaveLength(1);
  // Any alert the sign-in page showed, even for one frame, was kept across the redirect.
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("alerts") ?? "[]"))).toEqual([]);
}

for (const [name, viewport] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1280, height: 800 }]] as const) {
  test(`${name}: the sixth digit and the form submit in the same tick send one check and show no error`, async ({ page }) => {
    const { field, code, checks } = await openCodeStep(page, viewport);
    await field.pressSequentially(code.slice(0, 5), { delay: 5 });
    // The Android case in one synchronous step: the sixth digit arrives as an input event and the keyboard's Go key submits the form at once, before the page has
    // rendered the sixth digit; then the Sign in tap submits it again.
    await page.evaluate((last) => {
      const input = document.querySelector<HTMLInputElement>("#code")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, `${input.value}${last}`);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.form!.requestSubmit();
      input.form!.requestSubmit();
    }, code[5]);
    await expectSignedInWithoutFlash(page, checks);
  });

  test(`${name}: a finished code submitted twice in one tick while the check is running sends one check and shows no error`, async ({ page }) => {
    const { field, code, checks } = await openCodeStep(page, viewport);
    await field.pressSequentially(code, { delay: 5 });
    // The code completed and its check is on the wire (held for a second); the keyboard's Go key and a tap on Sign in submit the form twice in the same tick.
    await expect.poll(() => checks.length).toBe(1);
    await page.evaluate(() => { const form = document.querySelector<HTMLInputElement>("#code")!.form!; form.requestSubmit(); form.requestSubmit(); });
    await expectSignedInWithoutFlash(page, checks);
  });
}
