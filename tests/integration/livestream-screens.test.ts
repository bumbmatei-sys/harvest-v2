vi.mock("server-only", () => ({}));

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { listLiveEvents, liveTimeZone, publishLiveNotes, readLiveNotes, saveLiveEvent } from "../../src/server/community-live";
import { getLiveControlRoom } from "../../src/server/community-live-control";
import { listMinistryLive } from "../../src/server/community-live-ministry";
import { createCommunity } from "../../src/server/communities";
import { createDoc } from "../../src/server/docs";
import { eventFeed, readEventNotices } from "../../src/server/event-notices";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// Livestream screens (0327): the set-up settings, the in-app reminder before the start, and a stream past its limit ending on a manager's read.
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, circle: string;
const slug = "live-screens-circle";
const soon = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const stream = (over: Record<string, unknown> = {}) => ({ title: "Sunday worship", videoUrl: "https://youtu.be/dQw4w9WgXcQ", scheduledStart: soon(10), scheduledEnd: null, state: "scheduled", commentsMode: "held", version: 0,
  options: { coverFileId: null, prayersEnabled: false, reminderMinutes: 15 }, ...over });
const reminders = async (user: string) => (await eventFeed(f.db, user)).filter((item) => item.kind === "live_reminder");

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("HARVEST_DOCS", "enabled");
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "lvsc");
  circle = (await createCommunity(f.db, people.owner, people.tenant, { name: "Live circle", slug })).id;
  await f.admin.query("update communities set status='published' where id=$1", [circle]);
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,status) values ($1,$2,$3,'active')", [people.tenant, circle, people.member]);
  await f.admin.query("insert into entitlements (tenant_id,id,user_id,resource_type,resource_id,source) values ($1,gen_random_uuid(),$2,'community',$3,'admin_grant')", [people.tenant, people.member, circle]);
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await f?.close(); });

it("saves the set-up settings and reminds each member once before the start, not after a cancel or a moved start", async () => {
  const saved = await saveLiveEvent(f.db, people.owner, slug, null, stream()) as { id: string; prayers_enabled: boolean; reminder_minutes: number };
  expect([saved.prayers_enabled, saved.reminder_minutes]).toEqual([false, 15]);
  const [mine] = await reminders(people.member);
  expect(mine).toMatchObject({ subject: "Sunday worship", unread: true, href: `/communities/${slug}/live?event=${saved.id}` });
  expect(await reminders(people.member)).toHaveLength(1);
  await readEventNotices(f.db, people.member, "all");
  expect((await reminders(people.member)).map((item) => item.unread)).toEqual([false]);
  expect(await reminders(people.outsider)).toEqual([]);

  // Moved well ahead: the old reminder is no longer true, and the new time is not due yet.
  const move = (version: number, over: Record<string, unknown>) => saveLiveEvent(f.db, people.owner, slug, saved.id, stream({ version, ...over }));
  const moved = await move(1, { scheduledStart: soon(3000) }) as { version: number };
  expect(await reminders(people.member)).toEqual([]);
  const back = await move(moved.version, { scheduledStart: soon(5) }) as { version: number };
  expect((await reminders(people.member)).map((item) => item.unread)).toEqual([true]);
  await move(back.version, { scheduledStart: soon(5), state: "cancelled" });
  expect(await reminders(people.member)).toEqual([]);
});

it("ends a stream past its limit when the ministry's Livestream page is read", async () => {
  const made = await saveLiveEvent(f.db, people.owner, slug, null, stream({ title: "Long night", options: undefined })) as { id: string };
  await saveLiveEvent(f.db, people.owner, slug, made.id, stream({ title: "Long night", state: "live", version: 1, options: undefined }));
  await f.admin.query("update community_live_events set started_at = now() - interval '13 hours' where id=$1", [made.id]);
  const page = await listMinistryLive(f.db, people.owner, people.tenant);
  expect(page.communities.map((item) => item.slug)).toEqual([slug]);
  expect(page.events.find((item) => item.id === made.id)?.state).toBe("ended");
  expect((await listLiveEvents(f.db, people.member, slug, made.id))[0].state).toBe("ended");
});

it("shows the ministry's time zone to whoever may see the livestreams, and UTC to anyone else", async () => {
  await f.admin.query("update workspaces set time_zone='Europe/Bucharest' where tenant_id=$1", [people.tenant]);
  expect(await liveTimeZone(f.db, people.member, slug)).toBe("Europe/Bucharest");
  expect(await liveTimeZone(f.db, people.outsider, slug)).toBe("UTC");
});

it("takes published sermon notes back: saving without a document leaves a member nothing to read", async () => {
  const doc = await createDoc(f.db, people.owner, people.tenant, { title: "Sunday notes" }) as { id: string };
  const made = await saveLiveEvent(f.db, people.owner, slug, null, stream({ title: "With notes", notesDocId: doc.id, options: undefined })) as { id: string };
  await publishLiveNotes(f.db, people.owner, slug, made.id, { action: "publish" });
  await expect(readLiveNotes(f.db, people.member, slug, made.id)).resolves.toBeTruthy();
  await saveLiveEvent(f.db, people.owner, slug, made.id, stream({ title: "With notes", version: 1, notesDocId: null, options: undefined }));
  await expect(readLiveNotes(f.db, people.member, slug, made.id)).rejects.toMatchObject({ status: 404 });
});

it("gives a collaborator who manages Communities the same page, and one with view only nothing", async () => {
  await f.admin.query("update workspace_members set role_id='collaborator' where tenant_id=$1 and user_id=$2", [people.tenant, people.viewer]);
  await f.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values($1,$2,'communities','manage',$3)", [people.tenant, people.viewer, people.owner]);
  const page = await listMinistryLive(f.db, people.viewer, people.tenant);
  expect(page.communities.map((item) => item.slug)).toEqual([slug]);
  // A stream that has started keeps its start time.
  const start = soon(10);
  const made = await saveLiveEvent(f.db, people.viewer, slug, null, stream({ scheduledStart: start, title: "By a helper", options: undefined })) as { id: string; version: number };
  const live = await saveLiveEvent(f.db, people.viewer, slug, made.id, stream({ scheduledStart: start, title: "By a helper", state: "live", version: 1, options: undefined })) as { version: number };
  vi.stubEnv("HARVEST_COMMUNITY_CHAT", "enabled");
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_COMMENTS", "enabled");
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_CONTROL_ROOM", "enabled");
  // Chat moderation is not theirs: the page stays whole without the control room.
  await expect(getLiveControlRoom(f.db, people.viewer, slug, made.id)).rejects.toMatchObject({ status: 404 });
  expect((await listMinistryLive(f.db, people.viewer, people.tenant)).communities.map((item) => item.controlRoom)).toEqual([false]);
  expect((await listMinistryLive(f.db, people.owner, people.tenant)).communities.map((item) => item.controlRoom)).toEqual([true]);
  const ended = await saveLiveEvent(f.db, people.viewer, slug, made.id, stream({ scheduledStart: start, title: "By a helper", state: "ended", version: live.version, options: undefined })) as { state: string };
  expect(ended.state).toBe("ended");
  expect((await listMinistryLive(f.db, people.viewer, people.tenant)).events.map((item) => item.title)).toContain("By a helper");
  const draft = await saveLiveEvent(f.db, people.viewer, slug, null, stream({ title: "Still a draft", state: "draft", options: undefined })) as { id: string };
  expect((await listLiveEvents(f.db, people.viewer, slug, draft.id))[0].state).toBe("draft");

  await f.admin.query("update workspace_member_access set level='view' where tenant_id=$1 and user_id=$2", [people.tenant, people.viewer]);
  await expect(listMinistryLive(f.db, people.viewer, people.tenant)).rejects.toThrow();
  await expect(saveLiveEvent(f.db, people.viewer, slug, null, stream({ title: "Not allowed", options: undefined }))).rejects.toMatchObject({ status: 404 });
});

it("keeps published notes when a save does not speak of them", async () => {
  const doc = await createDoc(f.db, people.owner, people.tenant, { title: "Kept notes" }) as { id: string };
  const made = await saveLiveEvent(f.db, people.owner, slug, null, stream({ title: "Kept", notesDocId: doc.id, options: undefined })) as { id: string };
  await publishLiveNotes(f.db, people.owner, slug, made.id, { action: "publish" });
  await saveLiveEvent(f.db, people.owner, slug, made.id, stream({ title: "Kept, renamed", version: 1, options: undefined }));
  await expect(readLiveNotes(f.db, people.member, slug, made.id)).resolves.toBeTruthy();
});
