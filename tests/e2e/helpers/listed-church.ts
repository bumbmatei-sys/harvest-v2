import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { discoverAdmin } from "./discover";
import { origin } from "./session";

/** Lists one church of the signed-in person's own, staff verification included: the Churches screen draws its map only when a church is listed. */
export async function listChurch(page: Page) {
  const headers = { origin }, name = `Mapped Church ${randomUUID().slice(0, 6)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
  const profile = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Main", address1: "1 Example Road", city: "Orlando", region: "Florida", country: "GB", serviceTimes: ["Sunday 10:00"], services: [], primary: true, visibility: "public", latitude: 35.8995, longitude: 14.5128 }] } });
  expect(profile.ok(), await profile.text()).toBe(true);
  expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
  const admin = await discoverAdmin();
  try { await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]); } finally { await admin.end(); }
}
