import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";

// Sign-in: no false wrong-code flash. On a phone the sixth digit can be reported twice and the keyboard's Go key submits the form as well; the second check of a
// code that was just used used to fail and show the wrong-code error for a moment before the redirect. Exactly one check is sent and no alert ever appears.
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

for (const [name, viewport] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1280, height: 800 }]] as const) {
  test(`${name}: a code typed fast and submitted again sends one check and never shows an error`, async ({ page }) => {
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
    const checks: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/api/auth/sign-in/email-otp")) checks.push(request.url()); });
    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send sign-in code" }).click();
    const field = page.getByRole("textbox", { name: "Six-digit code", exact: true });
    await expect(field).toBeVisible({ timeout: 20_000 });
    const code = await mailedCode(email);
    // Fast typing, then the keyboard's Go key and a tap on Sign in straight after the sixth digit.
    await field.pressSequentially(code, { delay: 5 });
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /^Sign in$|^Please wait/ }).click({ force: true, noWaitAfter: true, timeout: 2_000 }).catch(() => undefined);
    await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 });
    await page.waitForLoadState("load");
    expect(checks).toHaveLength(1);
    // Any alert the sign-in page showed, even for one frame, was kept across the redirect.
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("alerts") ?? "[]"))).toEqual([]);
  });
}
