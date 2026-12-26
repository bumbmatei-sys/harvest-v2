import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, setBioVisibility, transitionBioPage } from "../../src/server/link-in-bio";
import { setEventPublicPage } from "../../src/server/public-events";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// Discover > Events: `public_event_search` answers signed out, with published, listed events of published ministry pages and nothing else.
vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
type Hit = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; online: boolean; place: string | null; host: string; handle: string; slug: string };

async function search(options: { q?: string; from?: string; to?: string; after?: Hit; limit?: number } = {}) {
  const { rows } = await db().execute<{ result: Hit[] }>(sql`select public.public_event_search(${options.q ?? null}, ${options.from ?? null}::timestamptz, ${options.to ?? null}::timestamptz,
    ${options.after?.startsAt ?? null}::timestamptz, ${options.after?.id ?? null}::uuid, ${options.limit ?? 24}) as result`);
  return rows[0].result;
}
const titles = async (options: Parameters<typeof search>[0] = {}) => (await search(options)).map((hit) => hit.title);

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

async function event(title: string, days: number, options: { publish?: boolean; listed?: boolean; online?: boolean; showLocation?: boolean; other?: boolean } = {}) {
  const owner = options.other ? people.outsider : people.owner, tenant = options.other ? people.other : people.tenant, id = randomUUID();
  await saveEvent(db(), owner, tenant, id, { version: 0, title, description: "Private words.", timeZone: "America/New_York", startsAt: at(days), endsAt: at(days + 0.1),
    capacity: 40, joinUrl: null, location: "12 Main Street, Orlando" });
  if (options.publish !== false) await transitionEvent(db(), owner, tenant, id, { action: "publish", version: 1 });
  await setEventPublicPage(db(), owner, tenant, id, { listed: options.listed !== false, online: options.online ?? false, showLocation: options.showLocation ?? true });
  return id;
}

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "evsearch");
  await publishPage(people.owner, people.tenant, "open-fields-search", "Open Fields Ministry");
  await publishPage(people.outsider, people.other, "hill-chapel-search", "Hill Chapel");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fixture?.close(); });

it("lists published, listed events of every published page, signed out, and only the public facts", async () => {
  await event("Sunday gathering", 2);
  await event("Chapel supper", 3, { other: true });
  await event("Draft picnic", 4, { publish: false });
  await event("Link only dinner", 5, { listed: false });
  const cancelled = await event("Cancelled walk", 6);
  await transitionEvent(db(), people.owner, people.tenant, cancelled, { action: "cancel", version: 2 });
  const found = await search();
  expect(found.map((hit) => hit.title)).toEqual(["Sunday gathering", "Chapel supper"]);
  expect(found[0]).toMatchObject({ online: false, place: "12 Main Street, Orlando", host: "Open Fields Ministry", handle: "open-fields-search", timeZone: "America/New_York" });
  expect(found[0].slug).toMatch(/^sunday-gathering-[0-9a-f]{6}$/);
  expect(Object.keys(found[0]).sort()).toEqual(["endsAt", "handle", "host", "id", "online", "place", "slug", "startsAt", "timeZone", "title"]);
});

it("gives a place only when it is shown and the event is not online", async () => {
  await event("Hidden place", 7, { showLocation: false });
  await event("Online study", 8, { online: true });
  const found = await search({ q: "place" });
  expect(found).toMatchObject([{ title: "Hidden place", place: null }]);
  expect(await search({ q: "online study" })).toMatchObject([{ online: true, place: null }]);
});

it("matches the title or the host, taking wildcard characters as written", async () => {
  expect(await titles({ q: "SUNDAY" })).toEqual(["Sunday gathering"]);
  expect(await titles({ q: "hill chapel" })).toEqual(["Chapel supper"]);
  expect(await titles({ q: "%" })).toEqual([]);
  expect(await titles({ q: "s_nday" })).toEqual([]);
  expect(await titles({ q: "Private words" })).toEqual([]);
});

it("keeps to the date window, leaving out what has ended unless the window starts earlier", async () => {
  const past = await event("Last month", 9);
  await fixture.admin.query("update events set starts_at=$2, ends_at=$3 where id=$1", [past, at(-30), at(-29.9)]);
  expect(await titles()).not.toContain("Last month");
  expect((await titles({ from: at(-40) }))[0]).toBe("Last month");
  expect(await titles({ from: at(2.5), to: at(6.5) })).toEqual(["Chapel supper"]);
});

it("pages by start and id and clamps the page size", async () => {
  const all = await search({ limit: 50 });
  const first = await search({ limit: 2 }), second = await search({ limit: 2, after: first[1] });
  expect([...first, ...second]).toEqual(all.slice(0, 4));
  expect(await search({ limit: 0 })).toHaveLength(1);
  expect((await search({ limit: 500 })).length).toBeLessThanOrEqual(50);
});

it("leaves out an Unlisted page, which is only for those with its link, and shows it again once Public", async () => {
  expect(await titles({ q: "chapel supper" })).toEqual(["Chapel supper"]);
  await setBioVisibility(db(), people.outsider, people.other, { visibility: "unlisted" });
  expect(await titles({ q: "chapel supper" })).toEqual([]);
  expect(await titles({ q: "hill chapel" })).toEqual([]);
  expect(await titles()).not.toContain("Chapel supper");
  await setBioVisibility(db(), people.outsider, people.other, { visibility: "public" });
  expect(await titles({ q: "chapel supper" })).toEqual(["Chapel supper"]);
});

it("drops a ministry whose page is unpublished, and leaves no flag behind for the caller", async () => {
  const page = await getBioPage(db(), people.outsider, people.other);
  await transitionBioPage(db(), people.outsider, people.other, { action: "unpublish", version: page.version });
  expect(await titles()).not.toContain("Chapel supper");
  await db().transaction(async (tx) => {
    await tx.execute(sql`select public.public_event_search(null, null, null, null, null)`);
    const { rows: [row] } = await tx.execute<{ flag: string | null }>(sql`select current_setting('app.public_event_search', true) as flag`);
    expect(row.flag ?? "").toBe("");
  });
});
