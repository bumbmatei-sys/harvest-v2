import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
import { testDatabase } from "../database";
import { communityPictureFiles, users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { setCommunityCover } from "../../src/server/community-pictures";
import { memberCommunityCover } from "../../src/server/community-cover";
import { publicCommunityCover } from "../../src/server/community-pictures-public";
import { withTenant } from "../../src/server/tenancy";

// The community hero cover (0253): a ready upload of the same community chosen through its own route, read only by someone who can read the community.
// Synthetic data and @example.invalid addresses only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, communityId: string, otherId: string;
const owner = "cover-owner", stranger = "cover-stranger";

async function upload(community: string, status: "ready" | "pending" = "ready") {
  const id = randomUUID();
  await withTenant(f.db, owner, tenant, "communities:manage", (tx) => tx.insert(communityPictureFiles).values({ id, tenantId: tenant, communityId: community, uploaderId: owner,
    key: `workspaces/${tenant}/communities/${community}/picture/${id}`, name: "cover.png", mime: "image/png", size: 10, checksum: "c".repeat(64), status }));
  return id;
}
async function publish(slug: string) {
  const id = (await createCommunity(f.db, owner, tenant, { name: `Cover ${slug}`, slug })).id;
  const { version } = await getCommunity(f.db, owner, tenant, id);
  const updated = await updateCommunity(f.db, owner, tenant, id, { version, visibility: "hidden", allowOpen: true });
  await publishCommunity(f.db, owner, tenant, id, { version: updated.version, published: true });
  return id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, stranger].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Cover ministry", "church")).tenantId;
  communityId = await publish("cover-main");
  otherId = await publish("cover-other");
});
afterAll(async () => { await f.close(); });

describe("community cover", () => {
  it("is read by a member of the community, not by a stranger, and only while set", async () => {
    expect(await memberCommunityCover(f.db, owner, "cover-main")).toBeNull();
    const file = await upload(communityId);
    const { version } = await getCommunity(f.db, owner, tenant, communityId);
    expect(await setCommunityCover(f.db, owner, { tenantId: tenant, communityId }, { fileId: file, version })).toMatchObject({ coverFileId: file });
    // Hidden community: the member read still works for its own people.
    expect(await memberCommunityCover(f.db, owner, "cover-main")).toMatchObject({ id: file, mime: "image/png" });
    expect(await memberCommunityCover(f.db, stranger, "cover-main")).toBeNull();
    expect(await memberCommunityCover(f.db, owner, "cover-other")).toBeNull();
    const next = (await getCommunity(f.db, owner, tenant, communityId)).version;
    await setCommunityCover(f.db, owner, { tenantId: tenant, communityId }, { fileId: null, version: next });
    expect(await memberCommunityCover(f.db, owner, "cover-main")).toBeNull();
  });

  it("shows visitors the cover of a public community only", async () => {
    const file = await upload(communityId);
    const { version } = await getCommunity(f.db, owner, tenant, communityId);
    await setCommunityCover(f.db, owner, { tenantId: tenant, communityId }, { fileId: file, version });
    // Hidden: no public page, so no public cover.
    expect(await publicCommunityCover(f.db, "cover-main")).toBeNull();
    const now = (await getCommunity(f.db, owner, tenant, communityId)).version;
    await updateCommunity(f.db, owner, tenant, communityId, { version: now, visibility: "unlisted" });
    expect(await publicCommunityCover(f.db, "cover-main")).toMatchObject({ id: file, mime: "image/png" });
    expect(await publicCommunityCover(f.db, "cover-other")).toBeNull();
    await f.admin.query("update community_picture_files set retired_at = now() where id = $1", [file]);
    expect(await publicCommunityCover(f.db, "cover-main")).toBeNull();
  });

  it("must be a ready upload of the same community", async () => {
    const foreign = await upload(otherId), pending = await upload(communityId, "pending");
    await expect(f.admin.query("update communities set cover_file_id = $1 where id = $2", [foreign, communityId])).rejects.toMatchObject({ code: "23514" });
    await expect(f.admin.query("update communities set cover_file_id = $1 where id = $2", [pending, communityId])).rejects.toMatchObject({ code: "23514" });
  });
});
