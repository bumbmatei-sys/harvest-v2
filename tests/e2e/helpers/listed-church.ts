import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { discoverAdmin } from "./discover";
import { origin } from "./session";
import { expect } from "./test";

/** Publishes a synthetic church with a public venue so the directory has a map. */
export async function publishListedChurch(page: Page) {
  const headers = { origin };
  const name = `Mapped Church ${randomUUID().slice(0, 6)}`;
  const workspace = await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } });
  expect(workspace.ok(), await workspace.text()).toBe(true);
  const { tenantId } = await workspace.json() as { tenantId: string };
  const profile = await page.request.put(`/api/workspaces/${tenantId}/profile`, {
    headers,
    data: {
      version: 0,
      published: true,
      fields: { name: { value: name, visibility: "public" } },
      locations: [{
        name: "Main", address1: "1 Example Road", city: "Orlando", region: "Florida", country: "GB",
        serviceTimes: ["Sunday 10:00"], services: [], primary: true, visibility: "public",
        latitude: 35.8995, longitude: 14.5128,
      }],
    },
  });
  expect(profile.ok(), await profile.text()).toBe(true);
  const listing = await page.request.put(`/api/workspaces/${tenantId}/church-directory`, {
    headers, data: { optedIn: true, publicVenues: true },
  });
  expect(listing.ok(), await listing.text()).toBe(true);
  const admin = await discoverAdmin();
  try {
    await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenantId]);
  } finally {
    await admin.end();
  }
  return tenantId;
}
