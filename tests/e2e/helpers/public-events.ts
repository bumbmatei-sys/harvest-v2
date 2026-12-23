import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { emptyBioDefinition } from "../../../src/lib/link-in-bio";
import { discoverAdmin } from "./discover";
import { origin } from "./session";

type Admin = Awaited<ReturnType<typeof discoverAdmin>>;
const headers = { origin };

/** Makes a ministry's public page published (written directly: the editor has its own specs), so its listed events are public. */
export async function publishHost(admin: Admin, page: Page, tenant: string, handle: string, name: string) {
  const read = await page.request.get(`/api/workspaces/${tenant}/link-in-bio`);
  expect(read.ok(), `${read.status()} ${await read.text()}`).toBe(true);
  await admin.q("update bio_pages set handle = $2, status = 'published', published = $3 where tenant_id = $1", [tenant, handle, JSON.stringify(emptyBioDefinition(name))]);
}

/** One published event with a listed public page; answers its event id and public slug. */
export async function publicEvent(page: Page, tenant: string, title: string, startsAt: Date, options: { location?: string | null; online?: boolean; timeZone?: string } = {}) {
  const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`;
  expect((await page.request.put(url, { headers, data: { version: 0, title, description: "", timeZone: options.timeZone ?? "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
    location: options.location ?? null, startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + 7_200_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(url, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  const listed = await page.request.put(`${url}/public-page`, { headers, data: { listed: true, online: options.online ?? false, showLocation: !options.online } });
  expect(listed.ok(), await listed.text()).toBe(true);
  return { id, slug: (await listed.json() as { slug: string }).slug };
}
