import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
vi.mock("../../src/server/storage", () => {
  const signed = { presignDownload: async (key: string) => `https://files.example.invalid/signed?object=${encodeURIComponent(key)}` };
  return { getStorage: () => signed, getFileStorage: () => signed, imageStorage: () => () => signed };
});
import { testDatabase } from "../database";
import { communityPictureFiles, users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { setCommunityPicture } from "../../src/server/community-pictures";
import { discoverCommunityPictures, publicCommunityPicture } from "../../src/server/community-pictures-public";
import { listDiscover } from "../../src/server/community-joining";
import { searchDiscover } from "../../src/server/discover/public";
import { withTenant } from "../../src/server/tenancy";
import { GET } from "../../src/app/communities/[slug]/picture/route";

// Public community pictures (founder, 4 Dec; 0189): the public page and Discover cards show a community's picture only when the community itself
// is public (and, for Discover, opted in and approved for its current fields, picture included), only from a ready, unretired file of that same
// community and ministry. The migrations run as a non-bypass owner, so the definers' owner policies are exercised as in production.
// Synthetic data and @example.invalid addresses only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let a: string, b: string;
const owner = "pic-owner", otherOwner = "pic-other";
const ids: Record<string, string> = {};
const files: Record<string, string> = {};

async function community(user: string, tenant: string, slug: string, opts: { visibility?: "listed" | "unlisted" | "hidden"; publish?: boolean; optIn?: boolean } = {}) {
  const id = (await createCommunity(f.db, user, tenant, { name: `Picture ${slug}`, slug })).id;
  const { version } = await getCommunity(f.db, user, tenant, id);
  const updated = await updateCommunity(f.db, user, tenant, id, { version, visibility: opts.visibility ?? "listed", allowOpen: true, discoverOptIn: opts.optIn ?? true });
  if (opts.publish ?? true) await publishCommunity(f.db, user, tenant, id, { version: updated.version, published: true });
  return id;
}
async function picture(user: string, tenant: string, communityId: string) {
  const id = randomUUID();
  await withTenant(f.db, user, tenant, "communities:manage", (tx) => tx.insert(communityPictureFiles).values({ id, tenantId: tenant, communityId, uploaderId: user,
    key: `workspaces/${tenant}/communities/${communityId}/picture/${id}`, name: "picture.png", mime: "image/png", size: 10, checksum: "b".repeat(64), status: "ready" }));
  const { version } = await getCommunity(f.db, user, tenant, communityId);
  await setCommunityPicture(f.db, user, { tenantId: tenant, communityId }, { fileId: id, version });
  return id;
}
/** The platform approves the listing for exactly its current fields (as a reviewer's decision would). */
async function approve(communityId: string) {
  await f.admin.query(`update discover_controls set review_state = 'approved', reviewed_by = $2, reviewed_at = now(), reviewed_hash = current_hash
    where resource_type = 'community' and resource_id = $1`, [communityId, owner]);
  const { rows: [row] } = await f.admin.query(`select l.content_hash = c.reviewed_hash as ok from discover_listings l join discover_controls c on c.resource_id = l.resource_id
    where l.resource_type = 'community' and l.resource_id = $1`, [communityId]);
  expect(row?.ok, `approved listing for ${communityId}`).toBe(true);
}
const route = async (slug: string) => GET(new Request(`http://localhost:3000/communities/${slug}/picture`), { params: Promise.resolve({ slug }) });
const discoverMap = async (...keys: string[]) => discoverCommunityPictures(f.db, keys.map((k) => ids[k]));

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, otherOwner].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  a = (await createWorkspace(f.db, owner, "Picture ministry", "church")).tenantId;
  b = (await createWorkspace(f.db, otherOwner, "Other picture ministry", "church")).tenantId;
  ids.listed = await community(owner, a, "pic-listed");
  ids.unlisted = await community(owner, a, "pic-unlisted", { visibility: "unlisted" });
  ids.hidden = await community(owner, a, "pic-hidden", { visibility: "hidden" });
  ids.draft = await community(owner, a, "pic-draft", { publish: false });
  ids.pending = await community(owner, a, "pic-pending");
  ids.noOptIn = await community(owner, a, "pic-no-opt-in", { optIn: false });
  ids.bare = await community(owner, a, "pic-bare");
  ids.other = await community(otherOwner, b, "pic-other");
  for (const key of ["listed", "unlisted", "hidden", "draft", "pending", "noOptIn"]) files[key] = await picture(owner, a, ids[key]);
  files.other = await picture(otherOwner, b, ids.other);
  for (const key of ["listed", "bare", "other"]) await approve(ids[key]);
}, 240_000);
afterAll(async () => { await f?.close(); });

describe("public page picture", () => {
  it("serves a published, listed or unlisted community's ready picture through a signed redirect, never the key in data", async () => {
    expect(await publicCommunityPicture(f.db, "pic-listed")).toMatchObject({ id: files.listed, mime: "image/png" });
    expect((await publicCommunityPicture(f.db, "pic-unlisted"))?.id).toBe(files.unlisted);
    const response = await route("pic-listed");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toContain(encodeURIComponent(`/communities/${ids.listed}/picture/${files.listed}`));
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    // The Discover cards and the page carry only the route address, not the storage object.
    const card = (await listDiscover(f.db, {})).items.find((item) => item.id === ids.listed);
    expect(card?.coverUrl).toBe(`/communities/pic-listed/picture?v=${files.listed}`);
    expect(JSON.stringify(card)).not.toContain("workspaces/");
  });

  it("refuses a private (hidden) community, even though it has a ready picture", async () => {
    expect(await publicCommunityPicture(f.db, "pic-hidden")).toBeNull();
    expect((await route("pic-hidden")).status).toBe(404);
  });

  it("refuses an unpublished community, and one that goes back to draft", async () => {
    expect(await publicCommunityPicture(f.db, "pic-draft")).toBeNull();
    expect((await route("pic-draft")).status).toBe(404);
    const { version } = await getCommunity(f.db, owner, a, ids.unlisted);
    await publishCommunity(f.db, owner, a, ids.unlisted, { version, published: false });
    expect(await publicCommunityPicture(f.db, "pic-unlisted")).toBeNull();
  });

  it("answers 404 for a community without a picture, an unknown address and a malformed one", async () => {
    expect((await route("pic-bare")).status).toBe(404);
    expect((await route("no-such-community")).status).toBe(404);
    expect((await route("../etc")).status).toBe(404);
  });

  it("refuses a retired file", async () => {
    const retiredCommunity = await community(owner, a, "pic-retired");
    const file = await picture(owner, a, retiredCommunity);
    expect((await publicCommunityPicture(f.db, "pic-retired"))?.id).toBe(file);
    await f.admin.query(`update community_picture_files set retired_at = now() where id = $1`, [file]);
    expect(await publicCommunityPicture(f.db, "pic-retired")).toBeNull();
    expect((await route("pic-retired")).status).toBe(404);
  });

  it("never serves another ministry's file, even if a community row pointed at it", async () => {
    const victim = await community(owner, a, "pic-borrow");
    // Bypass the database guard (as a corrupted row would) and point the community at the other ministry's ready file.
    const client = await f.admin.connect();
    try {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      await client.query(`update communities set picture_file_id = $1 where id = $2`, [files.other, victim]);
      await client.query("commit");
    } finally { client.release(); }
    expect(await publicCommunityPicture(f.db, "pic-borrow")).toBeNull();
    expect((await route("pic-borrow")).status).toBe(404);
    await approve(victim);
    expect((await discoverCommunityPictures(f.db, [victim])).has(victim)).toBe(false);
  });
});

describe("Discover card picture", () => {
  it("gives a picture only to listings Discover shows: approved, opted in, published, listed", async () => {
    const map = await discoverMap("listed", "unlisted", "hidden", "draft", "pending", "noOptIn", "bare", "other");
    expect(Object.fromEntries(map)).toEqual({ [ids.listed]: files.listed, [ids.other]: files.other });
  });

  it("refuses a listing not approved for Discover, while its public page still shows the picture", async () => {
    expect((await discoverMap("pending")).size).toBe(0);
    expect((await publicCommunityPicture(f.db, "pic-pending"))?.id).toBe(files.pending);
    expect((await listDiscover(f.db, {})).items.find((item) => item.id === ids.pending)?.coverUrl ?? null).toBeNull();
  });

  it("refuses a suspended ministry and a community Harvest paused", async () => {
    await f.admin.query(`insert into discover_ministry_standing (tenant_id, suspended, reason) values ($1, true, 'Synthetic suspension') on conflict (tenant_id) do update set suspended = true`, [b]);
    expect((await discoverMap("other")).size).toBe(0);
    await f.admin.query(`update discover_ministry_standing set suspended = false where tenant_id = $1`, [b]);
    expect((await discoverMap("other")).size).toBe(1);
    await f.admin.query(`insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, reason, changed_by) values ('community', $1, $2, $1, true, 'Synthetic', $3)`,
      [ids.other, b, owner]);
    expect((await discoverMap("other")).size).toBe(0);
    expect(await publicCommunityPicture(f.db, "pic-other")).toBeNull();
    await f.admin.query(`delete from community_takedowns where target_id = $1`, [ids.other]);
  });

  it("sends an approved listing back to review when its picture changes, so an unreviewed picture never shows", async () => {
    const next = await picture(owner, a, ids.listed);
    const { rows: [control] } = await f.admin.query(`select review_state from discover_controls where resource_type = 'community' and resource_id = $1`, [ids.listed]);
    expect(control.review_state).toBe("pending");
    expect((await discoverMap("listed")).size).toBe(0);
    // The public page shows the new picture at once; the old file was retired by the change.
    expect((await publicCommunityPicture(f.db, "pic-listed"))?.id).toBe(next);
    const { rows: [old] } = await f.admin.query(`select retired_at from community_picture_files where id = $1`, [files.listed]);
    expect(old.retired_at).not.toBeNull();
    await approve(ids.listed);
    expect((await discoverMap("listed")).get(ids.listed)).toBe(next);
  });

  it("adds the address to the unified Discover search results for communities only", async () => {
    const result = await searchDiscover(f.db, new URLSearchParams({ type: "community" }), { enabled: true, now: () => new Date() });
    const listed = result.items.find((item) => item.id === ids.listed), bare = result.items.find((item) => item.id === ids.bare);
    expect(listed?.coverUrl).toMatch(new RegExp(`^/communities/pic-listed/picture\\?v=[0-9a-f-]{36}$`));
    expect(bare?.coverUrl).toBeNull();
  });

  it("keeps the definer flag out of the entry resets' blind spot and the app role away from the files", async () => {
    for (const reset of ["blog_scope_clear()", "account_self_reset()", "community_definer_reset()"]) {
      const { rows: [{ def }] } = await f.admin.query(`select pg_get_functiondef('public.${reset}'::regprocedure) def`);
      expect(def, reset).toContain("'app.community_picture_public'");
    }
    // The application role cannot use the definers' flag to read another ministry's picture files.
    const seen = await withTenant(f.db, owner, a, "workspace:read", async (tx) => {
      await tx.execute(sql`select set_config('app.community_picture_public', ${ids.other}, true)`);
      return tx.select().from(communityPictureFiles);
    });
    expect(seen.every((row) => row.tenantId === a)).toBe(true);
  });
});
