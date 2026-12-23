import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { parseEventSearch, searchPublicEvents } from "../../src/server/discover/events";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { setEventPublicPage } from "../../src/server/public-events";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// Discover's read of `public_event_search` (the SQL's own rules are in public-event-search.test.ts): the words, the window and the next page.
vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

async function publishPage(owner: string, tenant: string, handle: string, name: string) {
  const page = await getBioPage(db(), owner, tenant), file = randomUUID();
  const saved = await saveBioDraft(db(), owner, tenant, { version: page.version, handle, definition: { ...emptyBioDefinition(name),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, tenant, page.id, `workspaces/${tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  await withUser(db(), owner, (tx) => tx.execute(sql`select public.bio_photo_operate(${tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb)`));
  const fresh = await getBioPage(db(), owner, tenant);
  await transitionBioPage(db(), owner, tenant, { action: "publish", version: fresh.version });
}

async function event(title: string, days: number) {
  const id = randomUUID();
  await saveEvent(db(), people.owner, people.tenant, id, { version: 0, title, description: "", timeZone: "UTC", startsAt: at(days), endsAt: at(days + 0.1), capacity: null, joinUrl: null, location: "Town hall" });
  await transitionEvent(db(), people.owner, people.tenant, id, { action: "publish", version: 1 });
  await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: true });
}

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "discevents");
  await publishPage(people.owner, people.tenant, "discover-events-test", "Grace");
  await event("Picnic soon", 1);
  await event("Picnic later", 20);
  await event("Choir far off", 60);
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fixture?.close(); });

it("passes the words, window and page on, and says where the next page starts", async () => {
  const titles = async (params: Record<string, string>, limit?: number) => (await searchPublicEvents(db(), parseEventSearch(params), limit))!.items.map((item) => item.title);
  await expect(titles({})).resolves.toEqual(["Picnic soon", "Picnic later", "Choir far off"]);
  await expect(titles({ when: "week" })).resolves.toEqual(["Picnic soon"]);
  await expect(titles({ when: "month" })).resolves.toEqual(["Picnic soon", "Picnic later"]);
  await expect(titles({ q: "choir" })).resolves.toEqual(["Choir far off"]);
  const first = (await searchPublicEvents(db(), parseEventSearch({}), 2))!;
  expect(first.items.map((item) => item.title)).toEqual(["Picnic soon", "Picnic later"]);
  await expect(titles({ after: first.next! }, 2)).resolves.toEqual(["Choir far off"]);
  expect(parseEventSearch({ when: "ever", after: "nonsense" })).toEqual({ q: undefined, when: "upcoming", after: undefined });
});

it("drops a zero character, and says a search failed instead of answering none", async () => {
  expect(parseEventSearch({ q: "pic\0nic" }).q).toBe("picnic");
  await fixture.admin.query("revoke execute on function public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, integer) from harvest_app");
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(searchPublicEvents(db(), parseEventSearch({}))).resolves.toEqual({ items: [], next: null, failed: true });
  expect(quiet).toHaveBeenCalled();
});
