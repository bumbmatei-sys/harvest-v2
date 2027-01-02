import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { downloadEvent, eventJoinLink, getEvent, listComingEvents, rsvpEvent, saveEvent, transitionEvent } from "../../src/server/events";
import { listMyEvents } from "../../src/server/my-events";
import { saveLiveEvent } from "../../src/server/community-live";
import { liveDonationLink } from "../../src/server/community-live-donation";
import { sql } from "drizzle-orm";
import { withUser } from "../../src/server/tenancy";

// A community Harvest has paused gives nobody access through it (0442). What a person reaches another way stays, and all is back afterwards.
const people = ["p-owner", "p-host", "p-member", "p-both", "p-staff"];
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, paused: string, open: string, only: string, two: string, live: string;
const pause = (hidden: boolean) => hidden
  ? f.admin.query("insert into community_takedowns(tenant_id,community_id,target_type,target_id,hidden,reason,changed_by) values ($1,$2,'community',$2,true,'synthetic','p-owner')", [tenant, paused])
  : f.admin.query("delete from community_takedowns where target_id = $1", [paused]);
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

async function join(community: string, user: string, role = "member") {
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,role,status) values ($1,$2,$3,$4,'active')", [tenant, community, user, role]);
  await f.admin.query("insert into entitlements (tenant_id,user_id,resource_type,resource_id,source) values ($1,$2,'community',$3,'admin_grant')", [tenant, user, community]);
}
async function event(communities: string[]) {
  const id = randomUUID();
  await saveEvent(f.db, "p-owner", tenant, id, { version: 0, title: "Evening", description: "Synthetic.", timeZone: "Europe/Malta",
    startsAt: when(10), endsAt: when(90), capacity: 10, joinUrl: "https://meeting.example.test/room" });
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
  f = await testDatabase({ migrationOwner: true });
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
