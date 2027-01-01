import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { Pool } from "pg";
export const origin = process.env.E2E_ORIGIN ?? `http://127.0.0.1:${process.env.E2E_PORT ?? "3100"}`;
/**
 * Gives this browser its own made-up address. Codes are limited by address as well as by person, and a browser without one shares this machine's
 * with every other test. Call it for every browser that asks for a code.
 */
export async function ownAddress(page: Page, key: string = randomUUID()) {
  const [a, b, c] = createHash("sha256").update(key).digest();
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
}
export async function signIn(page: Page, email = `pr03-${randomUUID()}@example.test`) {
  await ownAddress(page, email);
  expect((await page.request.post("/api/auth/email-otp/send-verification-otp", { headers: { origin }, data: { email, type: "sign-in" } })).status()).toBe(200);
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).find((mail) => mail.to === email)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  expect((await page.request.post("/api/auth/sign-in/email-otp", { headers: { origin }, data: { email, otp: code } })).status()).toBe(200);
  return email;
}

/**
 * A second sign-in for somebody already signed in elsewhere (another browser): the one-a-minute rule for their address is moved back on this run's
 * own database, and the newest code is used.
 */
export async function signInAgain(page: Page, email: string) {
  await ownAddress(page);
  const url = (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.database`, "utf8")).trim();
  if (!new URL(url).pathname.startsWith("/harvest_test_")) throw new Error("LOCAL_FIXTURE_REQUIRED");
  const clock = new Pool({ connectionString: url, max: 1 });
  try { await clock.query("update otp_cooldowns set sent_at = now() - interval '61 seconds' where email = $1", [email]); } finally { await clock.end(); }
  const mails = async () => (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8")).trim().split("\n");
  const before = (await mails()).length;
  expect((await page.request.post("/api/auth/email-otp/send-verification-otp", { headers: { origin }, data: { email, type: "sign-in" } })).status()).toBe(200);
  let code = "";
  await expect.poll(async () => {
    const since = (await mails()).slice(before).map((line) => JSON.parse(line) as { to: string; text: string });
    code = since.filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  expect((await page.request.post("/api/auth/sign-in/email-otp", { headers: { origin }, data: { email, otp: code } })).status()).toBe(200);
}
