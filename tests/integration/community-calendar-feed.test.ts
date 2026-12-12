import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { communityCalendarFeedResponse, communityCalendarState, resetCommunityCalendar, revokeCommunityCalendar } from "@/server/community-calendar-feed";
import { createCommunity } from "@/server/communities";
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

async function event({ tenantId, communityId }: typeof own, title: string, published: boolean) {
  const id = randomUUID();
  await f.admin.query(`insert into events (tenant_id, id, title, description, starts_at, ends_at, time_zone, status, published_at)
    values ($1, $2, $3, 'Synthetic private details', '2030-07-14 08:15:00-04', '2030-07-14 09:00:00-04', 'America/New_York', $4, $5)`,
    [tenantId, id, title, published ? "published" : "draft", published ? new Date() : null]);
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
  expect(body).toContain("DTSTART:20300714T121500Z\r\nDTEND:20300714T130000Z");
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
