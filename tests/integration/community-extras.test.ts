import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { communityPresence, communityReplay, ownJoinAnswers } from "../../src/server/community-extras";
import { saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { withUser } from "../../src/server/tenancy";
import { sql } from "drizzle-orm";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, club: string;
const slug = "synthetic-extras", second = "synthetic-extras-second", foreign = "synthetic-extras-foreign";
const [owner, otherOwner, mod, member, peer, third, fourth, outsider] =
  ["owner","other-owner","mod","member","peer","third","fourth","outsider"].map((name) => `extras-${name}`);
const viewers = [mod, member, peer, third, fourth];

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, otherOwner, outsider, ...viewers].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic extras ministry")).tenantId;
  const otherTenant = (await createWorkspace(f.db, otherOwner, "Other synthetic ministry")).tenantId;
  club = (await createCommunity(f.db, owner, tenant, { slug, name: "Synthetic club" })).id;
  const secondId = (await createCommunity(f.db, owner, tenant, { slug: second, name: "Second synthetic club" })).id;
  await createCommunity(f.db, otherOwner, otherTenant, { slug: foreign, name: "Other synthetic club" });
  await f.admin.query("update communities set status='published'");
  for (const [id, person] of [...viewers.map((user) => [club, user]), [secondId, outsider]]) {
    await f.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status,join_answers) values($1,$2,$3,$4,'active',$5)",
      [tenant, id, person, person === mod ? "moderator" : "member", JSON.stringify({ question: `Synthetic answer for ${person}` })]);
    await f.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant')", [tenant, person, id]);
  }
}, 120_000);
afterAll(async () => { await f?.close(); });

it("counts active heartbeats once, hides small counts, and excludes expired rows", async () => {
  expect(await communityPresence(f.db, member, slug, false)).toEqual({ count: 0, few: false });
  await expect(communityPresence(f.db, outsider, slug, true)).rejects.toMatchObject({ status: 404 });
  await communityPresence(f.db, outsider, second, true);
  expect(await communityPresence(f.db, member, slug, true)).toEqual({ count: null, few: true });
  expect(await communityPresence(f.db, member, slug, true)).toEqual({ count: null, few: true });
  for (const person of viewers.filter((id) => id !== member)) await communityPresence(f.db, person, slug, true);
  expect(await communityPresence(f.db, member, slug, false)).toEqual({ count: 5, few: false });
  await f.admin.query("update community_view_presence set expires_at=now()-interval '1 second' where community_id=$1", [club]);
  expect(await communityPresence(f.db, member, slug, false)).toEqual({ count: 0, few: false });
  await communityPresence(f.db, member, slug, true);
  expect((await f.admin.query("select user_id from community_view_presence where community_id=$1", [club])).rows).toEqual([{ user_id: member }]);
  await expect(f.pool.query("select * from community_view_presence")).rejects.toMatchObject({ code: "42501" });
});

it("returns only the verified member's join answers", async () => {
  expect(await ownJoinAnswers(f.db, member, slug)).toEqual({ answers: { question: `Synthetic answer for ${member}` } });
  expect(await ownJoinAnswers(f.db, mod, slug)).toEqual({ answers: { question: `Synthetic answer for ${mod}` } });
  await expect(ownJoinAnswers(f.db, outsider, slug)).rejects.toMatchObject({ status: 404 });
  await expect(ownJoinAnswers(f.db, member, foreign)).rejects.toMatchObject({ status: 404 });
});

it("lets community moderators attach replays to a past event for eligible members of that placement", async () => {
  const id = randomUUID(), now = Date.now();
  await saveEvent(f.db, owner, tenant, id, { title: "Synthetic past event", timeZone: "UTC",
    startsAt: new Date(now + 3600_000).toISOString(), endsAt: new Date(now + 7200_000).toISOString(), version: 0 });
  await setEventPlacement(f.db, owner, tenant, id, club, true);
  const replay = { url: "https://video.example.invalid/replay", recap: "Synthetic recap" };
  const write = (person: string, address: string, value: typeof replay | null) =>
    communityReplay(f.db, person, address, id, { body: { replay: value } });
  await expect(write(mod, slug, replay)).rejects.toMatchObject({ status: 404 });
  await transitionEvent(f.db, owner, tenant, id, { version: 1, action: "publish" });
  await f.admin.query("update events set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where tenant_id=$1 and id=$2", [tenant, id]);
  await expect(write(member, slug, replay)).rejects.toMatchObject({ status: 404 });
  expect(await write(mod, slug, replay)).toEqual({ replay });
  expect(await communityReplay(f.db, member, slug, id)).toEqual({ replay });
  await expect(communityReplay(f.db, outsider, second, id)).rejects.toMatchObject({ status: 404 });
  await expect(communityReplay(f.db, otherOwner, foreign, id)).rejects.toMatchObject({ status: 404 });
  expect(await write(mod, slug, null)).toEqual({ replay: null });
  // Two hosts: the one who opened the form before the other saved is asked, and nothing is written over.
  const theirs = { url: replay.url, recap: "Theirs" }, mine = { url: replay.url, recap: "Mine" };
  const from = (person: string, value: typeof replay, was: typeof replay | null) => communityReplay(f.db, person, slug, id, { body: { replay: value, was } });
  await from(mod, theirs, null);
  await expect(from(mod, mine, null)).rejects.toMatchObject({ status: 409, details: { reason: "changed" } });
  expect(await communityReplay(f.db, member, slug, id)).toEqual({ replay: theirs });
  expect(await from(mod, mine, theirs)).toEqual({ replay: mine });
  // One changes the link, the other the recap, from the same start: both are kept.
  const link = { url: "https://video.example.invalid/other", recap: mine.recap }, words = { url: mine.url, recap: "Newer recap" };
  await from(mod, link, mine);
  expect(await from(mod, words, mine)).toEqual({ replay: { url: link.url, recap: words.recap } });
  await write(mod, slug, null);
  for (const [person, action, url, recap] of [[mod, "save_replay", replay.url, replay.recap], [member, "read_replay", null, null]] as const) {
    const { rows: [state] } = await withUser(f.db, person, async (tx) => {
      await tx.execute(sql`select public.community_extras_operate(${slug},${action},${id}::uuid,${url},${recap})`);
      return tx.execute<{ events_tenant: string | null }>(sql`select current_setting('app.events_tenant', true) as events_tenant`);
    });
    expect(state.events_tenant ?? "").toBe("");
  }
  const { rows: [missing] } = await withUser(f.db, member, async (tx) => {
    await tx.execute(sql`select public.community_extras_operate(${slug},'read_replay',${randomUUID()}::uuid,null,null)`);
    return tx.execute<{ events_tenant: string | null }>(sql`select current_setting('app.events_tenant', true) as events_tenant`);
  });
  expect(missing.events_tenant ?? "").toBe("");
});
