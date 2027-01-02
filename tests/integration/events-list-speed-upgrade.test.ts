import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { getEvent, listEvents, repeatEvent, saveEvent, transitionEvent } from "../../src/server/events";

// 0446 makes lists of events faster. Who gets which event, with what in it, must be as before: both are asked of the same data, drawn at random.
const functions = ["public.events_project(public.events,text,timestamptz)", "public.events_series_of(public.events)", "public.events_cover_of(public.events)",
  "public.events_occupied(uuid,uuid,timestamptz)", "public.events_waiting_ahead(public.events,text,timestamptz,timestamptz)"];
const people = ["s-owner", "s-staff", "s-host", "s-member", "s-muted", "s-both", "s-paused", "s-guest", "s-out"];
const DAY = 86_400_000;
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, events: string[] = [];

/** The same numbers on every run. */
let seed = 20270102;
const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
const pick = <T,>(of: readonly T[]) => of[Math.floor(random() * of.length)]!;

async function join(community: string, user: string, role = "member", muted = false) {
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,role,status,notifications_muted) values ($1,$2,$3,$4,'active',$5)", [tenant, community, user, role, muted]);
  await f.admin.query("insert into entitlements (tenant_id,user_id,resource_type,resource_id,source) values ($1,$2,'community',$3,'admin_grant')", [tenant, user, community]);
}
/** Everything a person is told: the list of the coming 99 days, and each event opened by itself. */
async function told() {
  const out: Record<string, unknown> = {};
  const range = { from: new Date(Date.now() - DAY).toISOString(), to: new Date(Date.now() + 98 * DAY).toISOString() };
  for (const user of people) {
    out[`${user} list`] = await listEvents(f.db, user, tenant, range).catch((error: { status?: number }) => error.status ?? "error");
    for (const [index, id] of events.entries()) out[`${user} ${index}`] = await getEvent(f.db, user, tenant, id).catch((error: { status?: number }) => error.status ?? "error");
  }
  return out;
}

// Both kinds of database owner: one that row rules hold, and one they do not.
describe.each([["an owner held by row rules", false], ["an owner that bypasses them", true]] as const)("0446, %s", (_, bypass) => {
beforeAll(async () => {
  events = []; seed = 20270102;
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true, ownerBypassesRowRules: bypass, beforeEventsListSpeedMigration: async (admin) => {
    await admin.query("create table b_before (def text)");
    for (const name of functions) await admin.query("insert into b_before select pg_get_functiondef($1::regprocedure)", [name]);
  } });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "s-owner", "Speed ministry", "church")).tenantId;
  await putMember(f.db, "s-owner", tenant, "s-staff@example.test", "admin");
  const communities: string[] = [];
  for (const name of ["open", "second", "paused"]) communities.push((await createCommunity(f.db, "s-owner", tenant, { name: `Speed ${name}`, slug: `speed-${name}` })).id);
  await f.admin.query("update communities set status='published' where tenant_id=$1", [tenant]);
  const [open, second, paused] = communities as [string, string, string];
  await join(open, "s-host", "moderator");
  await join(open, "s-member");
  await join(open, "s-muted", "member", true);
  await join(open, "s-both");
  await join(second, "s-both");
  await join(second, "s-guest");
  await join(paused, "s-paused");
  await join(paused, "s-both");

  for (let n = 0; n < 40; n++) {
    const id = randomUUID(), starts = Date.now() + (1 + random() * 80) * DAY;
    await saveEvent(f.db, "s-owner", tenant, id, { version: 0, title: `Event ${n}`, description: "Synthetic.", timeZone: "UTC", capacity: pick([null, 1, 2, 3, 20]),
      startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() });
    for (const community of communities) if (random() < 0.4) await f.admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3)", [tenant, id, community]);
    if (random() < 0.85) {
      await transitionEvent(f.db, "s-owner", tenant, id, { action: "publish", version: 1 });
      if (random() < 0.1) await transitionEvent(f.db, "s-owner", tenant, id, { action: "cancel", version: 2 });
      else if (n % 13 === 0) await repeatEvent(f.db, "s-owner", tenant, id, { frequency: "weekly", version: 2 }).catch(() => {});
    }
    events.push(id);
  }
  // Some are on a public page, where a person without a community answers.
  for (const id of events) if (random() < 0.3) await f.admin.query("insert into event_public_pages(tenant_id,event_id,slug,listed) values ($1,$2,$3,$4)", [tenant, id, `speed-${id.slice(0, 8)}`, random() < 0.7]);
  const every = (await f.admin.query<{ id: string }>("select id from events where tenant_id=$1 order by starts_at, id", [tenant])).rows.map((row) => row.id);
  events = every.slice(0, 45);
  // Answers of every kind, with ways in that hold, that have lapsed, that never were, and through a public page.
  for (const id of events) for (const user of people) {
    if (random() < 0.55) continue;
    const state = pick(["going", "going", "waitlisted", "waitlisted", "maybe", "not_going"]);
    const current = (await f.admin.query<{ s: Record<string, { epoch: number }> }>("select public.events_sources($1,$2,$3,clock_timestamp()) s", [tenant, id, user])).rows[0]!.s;
    const kind = random();
    const sources = kind < 0.6 ? current : kind < 0.72 ? Object.fromEntries(Object.entries(current).map(([key, value]) => [key, { ...value, epoch: -1 }])) : kind < 0.88 ? { public: {} } : {};
    await f.admin.query("insert into event_rsvps(tenant_id,event_id,user_id,state,waitlisted_at,sources) values ($1,$2,$3,$4,$5,$6) on conflict do nothing",
      [tenant, id, user, state, state === "waitlisted" ? new Date(Date.now() - random() * DAY) : null, JSON.stringify(sources)]);
  }
  // One community is paused by Harvest.
  await f.admin.query("insert into community_takedowns(tenant_id,community_id,target_type,target_id,hidden,reason,changed_by) values ($1,$2,'community',$2,true,'synthetic','s-owner')", [tenant, paused]);
}, 600_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

  it("tells every person exactly what they were told before", async () => {
    const after = await told();
    for (const row of (await f.admin.query<{ def: string }>("select def from b_before")).rows) await f.admin.query(row.def);
    expect((await f.admin.query("select l.lanname from pg_proc p join pg_language l on l.oid=p.prolang where p.proname='events_occupied'")).rows[0].lanname).toBe("sql");
    const before = await told();
    expect(after).toEqual(before);
    // The data holds the cases that matter.
    const opened = Object.values(before).filter((value): value is { canClaimSeat: boolean; rsvp: string | null; available: number | null; series: unknown } => typeof value === "object" && value !== null && !Array.isArray(value));
    for (const holds of [opened.some((event) => event.canClaimSeat), opened.some((event) => event.rsvp === "going"), opened.some((event) => event.rsvp === "waitlisted"),
      opened.some((event) => event.available === 0), opened.some((event) => event.series), Object.values(before).includes(404)]) expect(holds).toBe(true);
  }, 600_000);
});
