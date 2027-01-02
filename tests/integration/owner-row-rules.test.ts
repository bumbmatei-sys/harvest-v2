import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { createCommunity } from "../../src/server/communities";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { publicMinistryEvent, rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// Database functions must answer the same whether or not the database owner is bound by row rules.
describe.each([["an owner bound by row rules", true], ["an owner that bypasses them", false]] as const)("%s", (_name, restricted) => {
  let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>;
  const handle = `rules-${restricted ? "bound" : "free"}`;
  const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

  beforeAll(async () => {
    noNetwork();
    vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
    f = await testDatabase({ migrationOwner: restricted });
    people = await seedPeople(f, restricted ? "rulesb" : "rulesf");
    const page = await getBioPage(f.db, people.owner, people.tenant);
    const saved = await saveBioDraft(f.db, people.owner, people.tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Open Fields Ministry"), blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
    const file = randomUUID();
    await f.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
      [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
    await withUser(f.db, people.owner, async (tx) => tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb)`));
    await transitionBioPage(f.db, people.owner, people.tenant, { action: "publish", version: (await getBioPage(f.db, people.owner, people.tenant)).version });
  }, 240_000);
  afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await f?.close(); });

  it("a public event with its places taken answers full to the next visitor", async () => {
    const id = randomUUID();
    await saveEvent(f.db, people.owner, people.tenant, id, { version: 0, title: "One place", description: "", timeZone: "UTC", startsAt: when(600), endsAt: when(700), capacity: 1, joinUrl: null, location: "Hall" });
    await transitionEvent(f.db, people.owner, people.tenant, id, { action: "publish", version: 1 });
    const { slug } = await setEventPublicPage(f.db, people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    await rsvpPublicEvent(f.db, people.outsider, handle, slug!, { state: "going" });
    expect(await rsvpPublicEvent(f.db, people.admin, handle, slug!, { state: "going" })).toEqual({ outcome: "full" });
    expect((await f.admin.query("select user_id from event_rsvps where event_id = $1 and state = 'going'", [id])).rows).toEqual([{ user_id: people.outsider }]);
    // The one who has the place can answer again.
    await rsvpPublicEvent(f.db, people.outsider, handle, slug!, { state: "going" });
  });

  it("counts a member who is going through a community before letting a visitor in", async () => {
    const circle = (await createCommunity(f.db, people.owner, people.tenant, { name: "Circle", slug: `circle-${restricted ? "b" : "f"}` })).id;
    await f.admin.query("update communities set status='published' where id=$1", [circle]);
    await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,status) values ($1,$2,$3,'active')", [people.tenant, circle, people.member]);
    await f.admin.query("insert into entitlements (tenant_id,id,user_id,resource_type,resource_id,source) values ($1,$2,$3,'community',$4,'admin_grant')", [people.tenant, randomUUID(), people.member, circle]);
    const id = randomUUID();
    await saveEvent(f.db, people.owner, people.tenant, id, { version: 0, title: "Circle night", description: "", timeZone: "UTC", startsAt: when(600), endsAt: when(700), capacity: 1, joinUrl: null, location: "Hall" });
    await transitionEvent(f.db, people.owner, people.tenant, id, { action: "publish", version: 1 });
    await setEventPlacement(f.db, people.owner, people.tenant, id, circle, true);
    await rsvpEvent(f.db, people.member, people.tenant, id, { state: "going", expectedVersion: 0 });
    const { slug } = await setEventPublicPage(f.db, people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    expect((await publicMinistryEvent(f.db, handle, slug!))?.full).toBe(true);
    expect(await rsvpPublicEvent(f.db, people.outsider, handle, slug!, { state: "going" })).toEqual({ outcome: "full" });
    expect((await f.admin.query("select user_id from event_rsvps where event_id = $1 and state = 'going'", [id])).rows).toEqual([{ user_id: people.member }]);
  });

  it("names a ministry's plan for the sender of automatic messages", async () => {
    await f.admin.query("insert into ministry_plans (tenant_id, plan) values ($1, 'starter') on conflict (tenant_id) do update set plan = excluded.plan", [people.tenant]);
    const status = async () => (await f.workerPool.query("select plan, exempt from public.ministry_auto_dm_plan_status($1)", [people.tenant])).rows[0];
    expect(await status()).toEqual({ plan: "starter", exempt: false });
    // Nothing else is opened: the application still reads only through its own rules.
    const rows = await f.db.transaction(async (tx) => (await tx.execute(sql`select 1 from ministry_plans`)).rows);
    expect(rows).toEqual([]);
  });
});
