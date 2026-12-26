import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A link from a mail or a chat, opened after the session ran out, arrives where it pointed once the person signs in.
const expect = base.configure({ timeout: 90_000 });

async function throughTheForm(page: Page, email: string) {
  await page.locator("#sign-in-email").fill(email);
  // One code a minute for an address, so the step may only move on once the earlier one has aged.
  await expect(async () => {
    await page.locator("#sign-in-email").press("Enter");
    await expect(page.locator("#code")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 90_000, intervals: [10_000] });
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  await page.locator("#code").fill(code);
}

test("after an expired session, a deep link still arrives", async ({ page }) => {
  test.setTimeout(400_000);
  const email = `back-${randomUUID()}@example.invalid`, headers = { origin };
  await signIn(page, email);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const person = (await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Synthetic Ana Costa" } })).json()).id as string;
  for (const target of [`/workspaces/${tenant}/crm/people/${person}`, `/workspaces/${tenant}/files`, "/account/events"]) {
    await page.context().clearCookies();
    await page.goto(target);
    await expect(page).toHaveURL(/\/sign-in\?/);
    await throughTheForm(page, email);
    await expect(page).toHaveURL(new RegExp(`${target}$`));
  }
});
