import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect as base } from "./test";
import { origin } from "./session";
import { settleForAxe } from "./settle";

// Shared by the acceptance journeys (workflows PRD, section 13). Synthetic records; nothing is sent or charged.
const expect = base.configure({ timeout: 30_000 });
export const dir = process.env.U07_SHOTS ?? "audit-shots";
export const headers = { origin };

export async function send(page: Page, method: "post" | "put" | "patch" | "get" | "delete", url: string, data?: unknown, key: string = randomUUID()) {
  const response = await page.request[method](url, { headers: { ...headers, "idempotency-key": key }, ...(data === undefined ? {} : { data }) });
  expect(response.ok(), `${method} ${url}: ${await response.text()}`).toBe(true);
  return response.json();
}
/** The page as a person sees it: no sideways scroll, and a picture. */
export async function look(page: Page, name: string, width: number) {
  await settleForAxe(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} sideways scroll`).toBe(true);
  await page.screenshot({ path: `${dir}/journey-${name}-${width}.png` });
}
export const today = () => new Date().toISOString().slice(0, 10);
export async function finishReport(page: Page, api: string, project: string, summary: string) {
  const report = `${api}/campaigns/${project}/report`;
  await send(page, "post", report, { action: "start" });
  await send(page, "post", report, { action: "submit", revision: 1, summary });
  return send(page, "post", report, { action: "finish", revision: 2 });
}
