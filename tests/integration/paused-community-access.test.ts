import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
let routeDb: Awaited<ReturnType<typeof testDatabase>>["db"];
vi.mock("@/db/client", async (original) => ({ ...await original<typeof import("../../src/db/client")>(), getDb: () => routeDb }));
vi.mock("@/server/http", async (original) => ({ ...await original<typeof import("../../src/server/http")>(), verifyOrigin: () => {}, verifiedUser: async (request: Request) => request.headers.get("x-test-user") }));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { GET as doorList, POST as doorApply } from "../../src/app/api/workspaces/[tenantId]/events/[eventId]/check-ins/route";
import { GET as pass } from "../../src/app/api/workspaces/[tenantId]/events/[eventId]/pass/route";
import { eventRoster } from "../../src/server/events";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { downloadEvent, eventJoinLink, getEvent, listComingEvents, rsvpEvent, saveEvent, transitionEvent } from "../../src/server/events";
import { listMyEvents } from "../../src/server/my-events";
import { publishLiveNotes, saveLiveEvent } from "../../src/server/community-live";
import { liveDonationLink } from "../../src/server/community-live-donation";
import { sql } from "drizzle-orm";
import { withUser } from "../../src/server/tenancy";

// A community Harvest has paused gives nobody access through it (0442). What a person reaches another way stays, and all is back afterwards.
const people = ["p-owner", "p-host", "p-member", "p-both", "p-staff", "p-seat", "p-late", "p-wait"];
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, paused: string, open: string, only: string, two: string, live: string;
const pause = (hidden: boolean) => hidden
  ? f.admin.query("insert into community_takedowns(tenant_id,community_id,target_type,target_id,hidden,reason,changed_by) values ($1,$2,'community',$2,true,'synthetic','p-owner')", [tenant, paused])
  : f.admin.query("delete from community_takedowns where target_id = $1", [paused]);
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

async function join(community: string, user: string, role = "member") {
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,role,status) values ($1,$2,$3,$4,'active')", [tenant, community, user, role]);
  await f.admin.query("insert into entitlements (tenant_id,user_id,resource_type,resource_id,source) values ($1,$2,'community',$3,'admin_grant')", [tenant, user, community]);
}
async function event(communities: string[], capacity = 10) {
  const id = randomUUID();
  await saveEvent(f.db, "p-owner", tenant, id, { version: 0, title: "Evening", description: "Synthetic.", timeZone: "Europe/Malta",
    startsAt: when(10), endsAt: when(90), capacity, joinUrl: "https://meeting.example.test/room" });
  for (const community of communities) await f.admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3)", [tenant, id, community]);
  await transitionEvent(f.db, "p-owner", tenant, id, { action: "publish", version: 1 });
  return id;
}
/** What one person gets of one event, as the screens ask for it. */
async function reach(user: string, id: string) {
  const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number }) => error.status ?? 500);
  return {
    detail: await status(getEvent(f.db, user, tenant, id)),
    listed: JSON.stringify(await listComingEvents(f.db, user, tenant, Date.now()).catch(() => [])).includes(id),
    mine: JSON.stringify(await listMyEvents(f.db, user).catch(() => [])).includes(id),
    join: await status(eventJoinLink(f.db, user, tenant, id)),
    calendar: await status(downloadEvent(f.db, user, tenant, id)),
  };
}
const all = { detail: 200, listed: true, mine: true, join: 200, calendar: 200 };
const none = { detail: 404, listed: false, mine: false, join: 404, calendar: 404 };

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("HARVEST_EVENT_CHECKINS", "1");
  f = await testDatabase({ migrationOwner: true });
  routeDb = f.db;
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "p-owner", "Paused ministry", "church")).tenantId;
  await putMember(f.db, "p-owner", tenant, "p-staff@example.test", "admin");
  paused = (await createCommunity(f.db, "p-owner", tenant, { name: "Paused circle", slug: "paused-circle" })).id;
  open = (await createCommunity(f.db, "p-owner", tenant, { name: "Open circle", slug: "open-circle" })).id;
  await f.admin.query("update communities set status='published' where tenant_id=$1", [tenant]);
  await join(paused, "p-host", "admin");
  await join(paused, "p-member");
  await join(paused, "p-both");
  await join(open, "p-both");
  only = await event([paused]);
  two = await event([paused, open]);
  for (const user of ["p-member", "p-host", "p-both"]) await rsvpEvent(f.db, user, tenant, only, { state: "going", expectedVersion: 0 });
  live = (await saveLiveEvent(f.db, "p-host", "paused-circle", null, { title: "Live", videoUrl: "https://youtu.be/Synthetic01",
    scheduledStart: new Date().toISOString(), state: "scheduled", version: 0 }) as { id: string }).id;
  await saveLiveEvent(f.db, "p-host", "paused-circle", live, { title: "Live", videoUrl: "https://youtu.be/Synthetic01",
    scheduledStart: new Date().toISOString(), state: "live", version: 1 });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

describe("events of a paused community", () => {
  it("are closed to its members and hosts, stay for other ways in, and come back", async () => {
    for (const user of ["p-member", "p-host", "p-both"]) expect(await reach(user, only), `${user} before`).toEqual(all);
    await pause(true);
    try {
      for (const user of ["p-member", "p-host", "p-both"]) expect(await reach(user, only), `${user} paused`).toEqual(none);
      await expect(rsvpEvent(f.db, "p-member", tenant, only, { state: "not_going", expectedVersion: 1 })).rejects.toMatchObject({ status: 404 });
      // The same event in a second, open community; and the ministry's own staff.
      expect((await reach("p-both", two)).detail).toBe(200);
      expect((await reach("p-member", two)).detail).toBe(404);
      for (const user of ["p-owner", "p-staff"]) expect((await reach(user, only)).detail, user).toBe(200);
    } finally { await pause(false); }
    for (const user of ["p-member", "p-host", "p-both"]) expect(await reach(user, only), `${user} after`).toEqual(all);
    // The answer given before is still there.
    expect((await getEvent(f.db, "p-member", tenant, only)).rsvp).toBe("going");
  });
});

describe("seats and the door during a pause", () => {
  const going = (user: string, id: string, expectedVersion = 0) => rsvpEvent(f.db, user, tenant, id, { state: "going", expectedVersion });
  const taken = async (id: string) => (await f.admin.query("select public.events_occupied($1,$2,now()) as n", [tenant, id])).rows[0].n as number;

  it("keeps the seat, so there are never more people than seats, and the ministry's staff still let the person in", async () => {
    const one = await event([paused, open], 1);
    await join(paused, "p-seat");
    expect((await going("p-seat", one)).outcome).toBe("ok");
    await pause(true);
    try {
      expect(await taken(one)).toBe(1);
      // Someone who reaches the same event through the open community finds it full.
      expect((await going("p-both", one)).outcome).toBe("full");
      // The paused member sees nothing of it: no event, no pass.
      expect((await reach("p-seat", one)).detail).toBe(404);
      const context = { params: Promise.resolve({ tenantId: tenant, eventId: one }) };
      const ask = (user: string, path: string, body?: unknown) => new Request(`http://localhost:3000/${path}`, { method: body ? "POST" : "GET",
        headers: { "x-test-user": user, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      expect((await pass(ask("p-seat", "pass"), context)).status).toBe(404);
      // The staff's roster and door still count and check in the person.
      expect(JSON.stringify(await eventRoster(f.db, "p-owner", tenant, one, null))).toContain(`"userId":"p-seat"`);
      expect(JSON.stringify(await eventRoster(f.db, "p-owner", tenant, one, null))).toContain(`"eligible":true`);
      const list = await (await doorList(ask("p-staff", "check-ins"), context)).json();
      expect(list.counts.going).toBe(1);
      const row = list.items[0];
      expect(row.eligible).toBe(true);
      const checked = await doorApply(ask("p-staff", "check-ins", { clientActionId: randomUUID(), action: "check_in", baseVersion: row.version, occurredAt: when(0), userId: row.userId }), context);
      expect(await checked.json()).toMatchObject({ status: "applied" });
    } finally { await pause(false); }
    expect(await taken(one)).toBe(1);
    expect((await getEvent(f.db, "p-seat", tenant, one)).rsvp).toBe("going");
  });

  it("keeps a waiting place ahead of later people", async () => {
    const one = await event([paused, open], 1);
    await f.admin.query("update events set waitlist_enabled = true where id = $1", [one]);
    await join(paused, "p-wait");
    await going("p-both", one);
    expect((await rsvpEvent(f.db, "p-wait", tenant, one, { state: "waitlisted", expectedVersion: 0 })).outcome).toBe("ok");
    await pause(true);
    try {
      const ahead = (await f.admin.query("select public.events_waiting_ahead(e, 'p-late', null, now()) as n from events e where id = $1", [one])).rows[0].n;
      expect(ahead).toBe(1);
    } finally { await pause(false); }
  });

  it("does not refuse a person over their own seat when they answer again through another community", async () => {
    const one = await event([paused, open], 1);
    await join(paused, "p-late");
    const first = await going("p-late", one);
    await join(open, "p-late");
    await pause(true);
    try {
      expect((await going("p-late", one, first.outcome === "ok" ? (await getEvent(f.db, "p-late", tenant, one)).rsvpVersion : 0)).outcome).toBe("ok");
      expect(await taken(one)).toBe(1);
    } finally { await pause(false); }
    expect(await taken(one)).toBe(1);
  });
});

describe("points of a paused community", () => {
  it("are read by its owners and admins only", async () => {
    const read = (user: string, fn: "community_points" | "community_points_overview", action: string) => withUser(f.db, user, async (tx) =>
      (await tx.execute<{ r: { outcome: string } }>(fn === "community_points"
        ? sql`select public.community_points(${tenant}::uuid, ${paused}::uuid, ${action}, '{}'::jsonb) as r`
        : sql`select public.community_points_overview(${tenant}::uuid, ${paused}::uuid, ${action}, '{}'::jsonb) as r`)).rows[0].r.outcome);
    await f.admin.query("insert into community_point_settings(tenant_id,community_id,enabled,post_points,reply_points,lesson_points,event_points,thresholds) values ($1,$2,true,5,2,10,15,'{25}')", [tenant, paused]);
    expect(await read("p-member", "community_points", "read")).toBe("ok");
    expect(await read("p-member", "community_points_overview", "summary")).toBe("ok");
    await pause(true);
    try {
      expect(await read("p-member", "community_points", "read")).toBe("not_found");
      expect(await read("p-member", "community_points_overview", "summary")).toBe("not_found");
      expect(await read("p-host", "community_points", "read")).toBe("ok");
      expect(await read("p-host", "community_points_overview", "summary")).toBe("ok");
    } finally { await pause(false); }
    expect(await read("p-member", "community_points", "read")).toBe("ok");
  });
});

describe("livestreams of a paused community", () => {
  const input = (state: string, version: number) => ({ title: "Live", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString(), state, version });
  const version = async () => (await f.admin.query("select version from community_live_events where id=$1", [live])).rows[0].version as number;

  it("can be ended or called off with everything the set-up screen sends along", async () => {
    const options = { coverFileId: null, prayersEnabled: true, reminderMinutes: 60 };
    const stored = async (id: string) => (await f.admin.query("select state, version, scheduled_start from community_live_events where id=$1", [id])).rows[0];
    const make = async (state: "scheduled" | "live") => {
      const { id } = await saveLiveEvent(f.db, "p-host", "paused-circle", null, input("scheduled", 0)) as { id: string };
      if (state === "live") await saveLiveEvent(f.db, "p-host", "paused-circle", id, { ...input("live", 1), scheduledStart: (await stored(id)).scheduled_start.toISOString() });
      return id;
    };
    const running = await make("live"), planned = await make("scheduled");
    const send = async (id: string, state: string, extra: object = {}) => { const row = await stored(id);
      return saveLiveEvent(f.db, "p-host", "paused-circle", id, { ...input(state, row.version), scheduledStart: row.scheduled_start.toISOString(), scheduledEnd: null, options, ...extra }); };
    // A document chosen as the stream's notes: the screen publishes it again with every save, the one that ends the stream too.
    const { rows: [doc] } = await f.admin.query("insert into docs(tenant_id,title,owner_id) values($1,'Synthetic notes','p-owner') returning id", [tenant]);
    await f.admin.query("insert into doc_pages(tenant_id,doc_id,title,created_by,content) values($1,$2,'Page','p-owner',$3)", [tenant, doc.id, JSON.stringify({ type: "doc", content: [] })]);
    await saveLiveEvent(f.db, "p-owner", "paused-circle", running, { ...input("live", (await stored(running)).version), scheduledStart: (await stored(running)).scheduled_start.toISOString(), notesDocId: doc.id });
    await publishLiveNotes(f.db, "p-owner", "paused-circle", running, { action: "publish" });
    await pause(true);
    try {
      // A change that leaves it running is still refused.
      await expect(send(running, "live")).rejects.toMatchObject({ status: 404 });
      await send(running, "ended", { publicPage: true });
      expect((await stored(running)).state).toBe("ended");
      await publishLiveNotes(f.db, "p-owner", "paused-circle", running, { action: "publish" });
      await send(planned, "cancelled");
      expect((await stored(planned)).state).toBe("cancelled");
    } finally { await pause(false); }
  });

  it("are not planned or set up, a running one can still be ended, and planning works again", async () => {
    await pause(true);
    try {
      await expect(saveLiveEvent(f.db, "p-host", "paused-circle", null, input("scheduled", 0))).rejects.toMatchObject({ status: 404 });
      await expect(saveLiveEvent(f.db, "p-owner", "paused-circle", null, input("draft", 0))).rejects.toMatchObject({ status: 404 });
      await expect(liveDonationLink(f.db, "p-host", "paused-circle", live, { body: { url: "https://example.org/give" } })).rejects.toMatchObject({ status: 404 });
      await saveLiveEvent(f.db, "p-host", "paused-circle", live, { ...input("ended", await version()), scheduledStart: (await f.admin.query("select scheduled_start from community_live_events where id=$1", [live])).rows[0].scheduled_start.toISOString() });
      expect((await f.admin.query("select state from community_live_events where id=$1", [live])).rows[0].state).toBe("ended");
    } finally { await pause(false); }
    expect(((await saveLiveEvent(f.db, "p-host", "paused-circle", null, input("scheduled", 0))) as { id: string }).id).toBeTruthy();
  });
});
