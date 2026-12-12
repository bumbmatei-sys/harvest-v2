import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { users } from "@/db/schema";
import { communityCalendarFeedResponse, communityCalendarState, resetCommunityCalendar, revokeCommunityCalendar } from "@/server/community-calendar-feed";
import { createCommunity } from "@/server/communities";
import { withUser } from "@/server/tenancy";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const member = "calendar-member", owner = "calendar-owner", otherOwner = "calendar-other-owner";
const person = (id: string) => ({ id, name: "Synthetic " + id, email: id + "@example.invalid" });
let f: Awaited<ReturnType<typeof testDatabase>>;
let own: { tenantId: string; communityId: string };
let other: typeof own;
let eventId: string;
const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Outbound calls are disabled"));

async function community(user: string, slug: string, joined: boolean) {
  const { tenantId } = await createWorkspace(f.db, user, "Synthetic calendar ministry");
  const { id: communityId } = await createCommunity(f.db, user, tenantId, { slug, name: "Synthetic calendar community" });
  await f.admin.query("update communities set status = 'published' where tenant_id=$1 and id=$2", [tenantId, communityId]);
  if (joined) {
    await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1,$2,$3,'active')", [tenantId, communityId, member]);
    await f.admin.query("insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1,$2,'community',$3,'admin_grant')", [tenantId, member, communityId]);
  }
  return { tenantId, communityId };
}

// The feed covers events that ended up to 90 days ago through those starting within 12 months, so fixtures sit relative to today.
const day = 86_400_000;
const at = (offsetDays: number) => new Date(Math.floor(Date.now() / day + offsetDays) * day + 12 * 3_600_000 + 15 * 60_000);
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

async function event({ tenantId, communityId }: typeof own, title: string, published: boolean, offsetDays = 30) {
  const id = randomUUID();
  const starts = at(offsetDays);
  await f.admin.query(`insert into events (tenant_id, id, title, description, starts_at, ends_at, time_zone, status, published_at)
    values ($1, $2, $3, 'Synthetic private details', $4, $5, 'America/New_York', $6, $7)`,
    [tenantId, id, title, starts, new Date(starts.getTime() + 45 * 60_000), published ? "published" : "draft", published ? new Date() : null]);
  await f.admin.query("insert into community_event_links (tenant_id, community_id, event_id) values ($1,$2,$3)", [tenantId, communityId, id]);
  return id;
}

const file = (url: string) => new URL(url).pathname.split("/").at(-1)!;
const fetchFeed = (url: string) => communityCalendarFeedResponse(f.db, file(url));
beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://calendar.example.invalid");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([member, owner, otherOwner].map(person));
  own = await community(owner, "synthetic-calendar-own", true);
  other = await community(otherOwner, "synthetic-calendar-other", false);
  eventId = await event(own, "Synthetic event, July", true);
  await event(own, "Synthetic unpublished title", false);
  await event(other, "Synthetic other tenant title", true);
}, 120_000);
afterAll(async () => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  vi.unstubAllEnvs();
  await f?.close();
});

it("renders stable UIDs, UTC offsets, updates and cancellations with private cache headers", async () => {
  const { url } = await resetCommunityCalendar(f.db, member);
  const response = await fetchFeed(url);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-type")).toContain("text/calendar");
  const raw = await response.text();
  expect(raw.split("\r\n").every(line => Buffer.byteLength(line) <= 75)).toBe(true);
  const body = raw.replaceAll("\r\n ", "");
  const uid = `UID:${eventId}.${own.tenantId}@events.harvest`;
  expect(body).toContain(uid);
  expect(body).toContain(`DTSTART:${stamp(at(30))}\r\nDTEND:${stamp(new Date(at(30).getTime() + 45 * 60_000))}`);
  expect(body).toContain("SUMMARY:Synthetic event\\, July");
  expect(body).not.toMatch(/unpublished title|other tenant title|private details|@example.invalid/);
  await f.admin.query("update events set title='Synthetic changed event', version=2, updated_at=now() where tenant_id=$1 and id=$2", [own.tenantId, eventId]);
  expect(await (await fetchFeed(url)).text()).toContain("SEQUENCE:2\r\nSTATUS:CONFIRMED");
  await f.admin.query("update events set status='cancelled', version=3, updated_at=now() where tenant_id=$1 and id=$2", [own.tenantId, eventId]);
  const cancelled = (await (await fetchFeed(url)).text()).replaceAll("\r\n ", "");
  expect(cancelled).toContain(uid);
  expect(cancelled).toContain("SEQUENCE:3\r\nSTATUS:CANCELLED");
});

it("checks each community on refresh and accepts only the current token", async () => {
  const first = await resetCommunityCalendar(f.db, member);
  const next = await resetCommunityCalendar(f.db, member);
  expect(await communityCalendarState(f.db, member)).toEqual({ active: true, createdAt: next.createdAt });
  expect(await communityCalendarState(f.db, otherOwner)).toEqual({ active: false, createdAt: null });
  expect((await fetchFeed(first.url)).status).toBe(404);
  expect((await communityCalendarFeedResponse(null, file(next.url))).status).toBe(404);
  const setStatus = (status: string) => f.admin.query("update community_memberships set status=$1 where tenant_id=$2 and community_id=$3 and user_id=$4",
    [status, own.tenantId, own.communityId, member]);
  for (const status of ["left", "active", "banned"]) {
    await setStatus(status);
    const response = await fetchFeed(next.url);
    expect(response.status).toBe(200);
    expect((await response.text()).includes(eventId)).toBe(status === "active");
  }
  await revokeCommunityCalendar(f.db, member);
  expect((await fetchFeed(next.url)).status).toBe(404);
});

const feedHas = async (url: string, id: string) => {
  const response = await fetchFeed(url);
  expect(response.status).toBe(200);
  return (await response.text()).replaceAll("\r\n ", "").includes(id);
};

it("keeps a bounded window: up to 90 days back, 12 months ahead, at most 500 events", async () => {
  await f.admin.query("update community_memberships set status='active' where tenant_id=$1 and community_id=$2 and user_id=$3", [own.tenantId, own.communityId, member]);
  const { url } = await resetCommunityCalendar(f.db, member);
  const recent = await event(own, "Synthetic recent", true, -80);
  const old = await event(own, "Synthetic old", true, -100);
  const far = await event(own, "Synthetic far", true, 400);
  expect(await feedHas(url, recent)).toBe(true);
  expect(await feedHas(url, old)).toBe(false);
  expect(await feedHas(url, far)).toBe(false);
  await f.admin.query(`with made as (
      insert into events (tenant_id, id, title, description, starts_at, ends_at, time_zone, status, published_at)
      select $1, gen_random_uuid(), 'Synthetic bulk', 'Synthetic', now() + make_interval(days => 40, mins => g), now() + make_interval(days => 40, mins => g + 30),
        'UTC', 'published', now() from generate_series(1, 520) g returning tenant_id, id)
    insert into community_event_links (tenant_id, community_id, event_id) select tenant_id, $2, id from made`, [own.tenantId, own.communityId]);
  const body = await (await fetchFeed(url)).text();
  expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(500);
  expect(body.replaceAll("\r\n ", "")).toContain(recent);
  await f.admin.query("delete from events where tenant_id = $1 and title = 'Synthetic bulk'", [own.tenantId]);
  await revokeCommunityCalendar(f.db, member);
});

it("drops events of a draft, paused or no longer entitled community, and of a pending membership", async () => {
  const { url } = await resetCommunityCalendar(f.db, member);
  expect(await feedHas(url, eventId)).toBe(true);
  const restoreEvent = () => f.admin.query("update events set status='published' where tenant_id=$1 and id=$2", [own.tenantId, eventId]);
  await restoreEvent();
  const cases: [string, string, string][] = [
    ["draft community", "update communities set status='draft' where tenant_id=$1 and id=$2", "update communities set status='published' where tenant_id=$1 and id=$2"],
    ["paused by Harvest", `insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by) values ('community', $2, $1, $2, true, 'Synthetic', '${owner}')`,
      "delete from community_takedowns where tenant_id=$1 and target_id=$2"],
    ["entitlement revoked", `update entitlements set revoked_at=now() where tenant_id=$1 and resource_id=$2 and user_id='${member}'`,
      `insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1, '${member}', 'community', $2, 'admin_grant')`],
    ["entitlement expired", `update entitlements set valid_from=now() - interval '2 minutes', valid_until=now() - interval '1 minute' where tenant_id=$1 and resource_id=$2 and user_id='${member}' and revoked_at is null`,
      `insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1, '${member}', 'community', $2, 'admin_grant')`],
    ["pending membership", `update community_memberships set status='pending' where tenant_id=$1 and community_id=$2 and user_id='${member}'`,
      `update community_memberships set status='active' where tenant_id=$1 and community_id=$2 and user_id='${member}'`],
  ];
  for (const [label, apply, undo] of cases) {
    await f.admin.query(apply, [own.tenantId, own.communityId]);
    expect(await feedHas(url, eventId), label).toBe(false);
    await f.admin.query(undo, [own.tenantId, own.communityId]);
    expect(await feedHas(url, eventId), `${label} restored`).toBe(true);
  }
  await revokeCommunityCalendar(f.db, member);
});

it("never lets the app role read the credential hash", async () => {
  await resetCommunityCalendar(f.db, member);
  await expect(withUser(f.db, member, (tx) => tx.execute(sql`select community_calendar_hash from public.user_profiles where user_id = ${member}`)))
    .rejects.toMatchObject({ cause: { code: "42501" } });
  const { rows: [row] } = await withUser(f.db, member, (tx) => tx.execute<{ created_at: Date }>(sql`
    select community_calendar_created_at as created_at from public.user_profiles where user_id = ${member}`));
  expect(row.created_at).toBeTruthy();
  await revokeCommunityCalendar(f.db, member);
});

it("exports only when the subscription was issued, and deleting the account removes the credential", async () => {
  const { url } = await resetCommunityCalendar(f.db, member);
  const { createdAt } = await communityCalendarState(f.db, member);
  const { rows: [{ v }] } = await withUser(f.db, member, (tx) => tx.execute<{ v: { outcome: string; data: Record<string, Record<string, unknown>[]> } }>(sql`
    select public.account_export() as v`));
  expect(v.outcome).toBe("ok");
  expect(v.data.communityCalendarFeeds).toHaveLength(1);
  const [exported] = v.data.communityCalendarFeeds;
  expect(Object.keys(exported)).toEqual(["createdAt"]);
  expect(new Date(String(exported.createdAt)).toISOString()).toBe(createdAt);
  expect(JSON.stringify(v)).not.toMatch(/[0-9a-f]{64}/);
  const { rows: [{ d }] } = await withUser(f.db, member, (tx) => tx.execute<{ d: { outcome: string } }>(sql`select public.account_delete('DELETE') as d`));
  expect(d.outcome).toBe("deleted");
  expect((await f.admin.query("select count(*)::int n from user_profiles where community_calendar_hash is not null")).rows[0].n).toBe(0);
  expect((await fetchFeed(url)).status).toBe(404);
});
