import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, getPublicCommunity } from "../../src/server/community-joining";
import { listLivePrayers, submitLivePrayer, updateLivePrayer } from "../../src/server/community-live-prayer";
import { saveLiveEvent } from "../../src/server/community-live";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const slug = "synthetic-prayer", otherSlug = "synthetic-prayer-other", foreignSlug = "synthetic-prayer-foreign";
const [owner, admin, mod, author, reader, outside] = ["owner", "admin", "mod", "author", "reader", "outside"].map((id) => `live-prayer-${id}`);
const email = (user: string) => `${user}@example.invalid`;
let f: Awaited<ReturnType<typeof testDatabase>>, pool: Pool, db: typeof f.db;

async function createPublished(user: string, workspace: string, address: string) {
  const { id } = await createCommunity(db, user, workspace, { slug: address, name: `Synthetic ${address}` });
  const { version } = await getCommunity(db, user, workspace, id);
  const updated = await updateCommunity(db, user, workspace, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(db, user, workspace, id, { version: updated.version, published: true });
  return id;
}

async function join(user: string, address: string) {
  const page = await getPublicCommunity(db, address);
  if (!page) throw new Error("Synthetic community missing");
  await enterCommunity(db, user, address, { adult: true, rulesVersion: page.rulesVersion, questionsVersion: page.questionsVersion });
}

async function live(address = slug, actor = owner) {
  const config = { title: "Synthetic Live", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString() };
  const scheduled = await saveLiveEvent(db, actor, address, null, { ...config, state: "scheduled", version: 0 });
  return saveLiveEvent(db, actor, address, scheduled.id, { ...config, state: "live", version: scheduled.version });
}

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_PRAYER", "enabled");
  vi.stubEnv("LIVE_PRAYER_KEK_V1", randomBytes(32).toString("hex"));
  f = await testDatabase({ migrationOwner: true });
  pool = new Pool({ connectionString: f.appURL, max: 6, statement_timeout: 15_000 });
  db = drizzle(pool, { schema });
  await db.insert(schema.users).values([owner, admin, mod, author, reader, outside].map((id) => ({ id, name: id, email: email(id) })));
  const tenant = (await createWorkspace(db, owner, "Synthetic Live ministry")).tenantId;
  const foreign = (await createWorkspace(db, outside, "Synthetic foreign Live ministry")).tenantId;
  await putMember(db, owner, tenant, email(admin), "admin");
  const club = await createPublished(owner, tenant, slug);
  await createPublished(owner, tenant, otherSlug);
  await createPublished(outside, foreign, foreignSlug);
  for (const user of [mod, author, reader]) await join(user, slug);
  await join(reader, otherSlug);
  await f.admin.query("update community_memberships set role='moderator' where community_id=$1 and user_id=$2", [club, mod]);
}, 120_000);

afterAll(async () => { vi.unstubAllEnvs(); await pool?.end(); await f?.close(); });

const input = { body: "Synthetic prayer text", identity: "anonymous", privateReviewConsent: true, wallOptIn: true };

it("limits submission to members and audited review to the correct community's staff", async () => {
  const event = await live();
  await expect(submitLivePrayer(db, outside, slug, event.id, input)).rejects.toMatchObject({ status: 404 });
  await expect(submitLivePrayer(db, reader, otherSlug, event.id, input)).rejects.toMatchObject({ status: 404 });
  const { id } = await submitLivePrayer(db, author, slug, event.id, input);
  await expect(listLivePrayers(db, reader, slug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  await expect(listLivePrayers(db, owner, otherSlug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  await expect(listLivePrayers(db, outside, foreignSlug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  expect((await listLivePrayers(db, mod, slug, event.id, null, true)).requests)
    .toMatchObject([{ id, authorId: author, identity: "anonymous", body: input.body, state: "new" }]);
  expect((await f.admin.query("select actor_id, metadata from audit_logs where action='community.live.prayer.review_read' and target_id=$1", [id])).rows)
    .toMatchObject([{ actor_id: mod }]);
  const { rows: [row] } = await f.admin.query("select * from community_live_prayers where id=$1", [id]);
  expect(row.envelope).toMatchObject({ version: 3, wrappedKey: expect.any(String), ciphertext: expect.any(String) });
  expect(row.expires_at.getTime() - row.created_at.getTime()).toBe(90 * 86_400_000);
  expect(row).not.toHaveProperty("body");
  expect(JSON.stringify(row)).not.toContain(input.body);
  await expect(pool.query("select * from community_live_prayers")).rejects.toMatchObject({ code: "42501" });

  expect((await listLivePrayers(db, reader, slug, event.id, null, false)).requests).toEqual([]);
  await expect(updateLivePrayer(db, reader, slug, event.id, id, { action: "publish" })).rejects.toMatchObject({ status: 404 });
  await updateLivePrayer(db, mod, slug, event.id, id, { action: "publish" });
  // G7: 90 days from sending, 180 on the wall, and 30 from closing but never past the 90.
  const kept = async () => (await f.admin.query("select (extract(epoch from expires_at - created_at) / 86400)::float8 as sent, (extract(epoch from expires_at - clock_timestamp()) / 86400)::float8 as ahead from community_live_prayers where id=$1", [id])).rows[0];
  expect((await kept()).sent).toBeCloseTo(180, 3);
  await updateLivePrayer(db, mod, slug, event.id, id, { action: "unpublish" });
  expect((await kept()).sent).toBeCloseTo(90, 3);
  await updateLivePrayer(db, mod, slug, event.id, id, { action: "publish" });
  expect((await listLivePrayers(db, reader, slug, event.id, null, false)).requests)
    .toEqual([{ id, displayName: null, body: input.body }]);
  await expect(updateLivePrayer(db, mod, slug, event.id, id, { action: "pray" }))
    .resolves.toMatchObject({ state: "in_prayer", onWall: true });
  await updateLivePrayer(db, mod, slug, event.id, id, { action: "archive" });
  expect((await kept()).ahead).toBeCloseTo(30, 2);
  // Closing it again later does not give it another 30 days.
  await f.admin.query("update community_live_prayers set expires_at = clock_timestamp() + interval '2 days' where id=$1", [id]);
  await updateLivePrayer(db, mod, slug, event.id, id, { action: "archive" });
  expect((await kept()).ahead).toBeCloseTo(2, 2);
  expect((await listLivePrayers(db, reader, slug, event.id, null, false)).requests).toEqual([]);
  expect((await listLivePrayers(db, mod, slug, event.id, null, true)).requests).toEqual([]);
});

it("blocks wall sharing without opt-in and erases expired and account-owned requests", async () => {
  const event = await live();
  const { id: expired } = await submitLivePrayer(db, reader, slug, event.id, { ...input, wallOptIn: false });
  const { id: owned } = await submitLivePrayer(db, author, slug, event.id, input);
  await expect(updateLivePrayer(db, mod, slug, event.id, expired, { action: "publish" })).rejects.toMatchObject({ status: 409 });
  await f.admin.query("update community_live_prayers set expires_at=now()-interval '1 second' where id=$1", [expired]);
  expect((await listLivePrayers(db, mod, slug, event.id, null, true)).requests).toMatchObject([{ id: owned }]);
  const { rows: [sweep] } = await f.workerPool.query("select public.retention_run_rule('community_live_prayers') as outcome");
  expect(sweep.outcome).toMatchObject({ deleted: 1, errorCode: null });
  const { rows: [erasure] } = await withUser(db, author, (tx) => tx.execute(sql`select public.account_delete('DELETE') as result`));
  expect(erasure.result).toMatchObject({ outcome: "deleted" });
  expect((await f.admin.query("select id from community_live_prayers where id in ($1,$2)", [expired, owned])).rows).toEqual([]);
});

it("names the sender to owners, admins and moderators only, under the audited read, and resets the definer settings", async () => {
  // The earlier test erased its author's account, so this one brings its own sender.
  const sender = "live-prayer-sender";
  await db.insert(schema.users).values({ id: sender, name: sender, email: email(sender) });
  await join(sender, slug);
  const event = await live();
  const { id: hidden } = await submitLivePrayer(db, sender, slug, event.id, input);
  const { id: named } = await submitLivePrayer(db, reader, slug, event.id, { ...input, identity: "named" });
  for (const staff of [owner, admin, mod]) {
    const { requests } = await listLivePrayers(db, staff, slug, event.id, null, true);
    expect(requests.find((request) => request.id === hidden)).toMatchObject({ authorId: sender, authorName: sender, identity: "anonymous" });
    expect(requests.find((request) => request.id === named)).toMatchObject({ authorId: reader, authorName: reader, identity: "named" });
    const { rows } = await f.admin.query("select target_id, metadata from audit_logs where action='community.live.prayer.review_read' and actor_id=$1 and target_id in ($2,$3)",
      [staff, hidden, named]);
    expect(rows.map((row) => row.target_id).sort()).toEqual([hidden, named].sort());
    expect(rows.every((row) => row.metadata?.sender === true)).toBe(true);
  }
  // A member, another community's member and another ministry's owner never get the review read.
  await expect(listLivePrayers(db, reader, slug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  await expect(listLivePrayers(db, sender, slug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  await expect(listLivePrayers(db, outside, slug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  await expect(listLivePrayers(db, outside, foreignSlug, event.id, null, true)).rejects.toMatchObject({ status: 404 });
  expect((await f.admin.query("select count(*)::int as n from audit_logs where action='community.live.prayer.review_read' and actor_id in ($1,$2,$3) and target_id in ($4,$5)",
    [reader, sender, outside, hidden, named])).rows[0].n).toBe(0);

  // The member wall never carries the sender of an anonymous request, nor any author id.
  await updateLivePrayer(db, mod, slug, event.id, hidden, { action: "publish" });
  const wall = (await listLivePrayers(db, reader, slug, event.id, null, false)).requests;
  expect(wall).toEqual([{ id: hidden, displayName: null, body: input.body }]);
  expect(JSON.stringify(wall)).not.toContain(sender);

  // An account without a name is named as nothing, not as its id.
  await f.admin.query("update users set name='' where id=$1", [reader]);
  expect((await listLivePrayers(db, mod, slug, event.id, null, true)).requests.find((request) => request.id === named))
    .toMatchObject({ authorId: reader, authorName: null });
  await f.admin.query("update users set name=$1 where id=$1", [reader]);

  // The definer resets its transaction-local scope on the success path and on a refused read.
  for (const [actor, staff] of [[mod, true], [reader, true]] as const) {
    const settings = await withUser(db, actor, async (tx) => {
      await tx.execute(sql`select public.community_live_prayer_read(${slug}, ${event.id}::uuid, null::uuid, ${staff})`);
      return (await tx.execute<{ tenant: string | null; community: string | null }>(sql`select
        nullif(current_setting('app.community_definer_tenant', true), '') as tenant, nullif(current_setting('app.live_community', true), '') as community`)).rows[0];
    });
    expect(settings).toEqual({ tenant: null, community: null });
  }
});
