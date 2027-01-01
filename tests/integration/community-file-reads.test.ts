import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { archiveCommunity, createCommunity, getCommunity, listCategories, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { moderate, savePost } from "../../src/server/community-forum";
import { communityFileUrl, confirmCommunityUpload, createCommunityUpload } from "../../src/server/community-files";
import { staffCommunityTakedown, submitContentHarvestReport } from "../../src/server/community-takedown";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { passSecondCheck } from "../staff-check";

// A community file is read exactly as far as its post is: a post the reader cannot see gives no file.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, club: string, general: string;
const people = ["r-owner", "r-host", "r-writer", "r-member", "r-staff"];
const storage: StorageAdapter = {
  async presignUpload(key) { return { url: `https://storage.test/${key}`, method: "PUT", headers: {}, expiresIn: 60 }; },
  async inspect(key, expected) { return { size: (expected as { size: number }).size, mime: expected.mime, checksum: (expected as unknown as { checksum: string }).checksum }; },
  async presignDownload(key) { return `https://storage.test/${key}?signed=1`; },
};
const upload = async (kind: "cover" | "attachment", name: string, mime: string) => {
  const { file } = await createCommunityUpload(f.db, storage, "r-writer", "read-club", { kind, name, mime, size: 100, checksum: "c".repeat(64) });
  return (await confirmCommunityUpload(f.db, storage, "r-writer", "read-club", file.id, { async scan() { return "clean" as const; } })).id;
};
/** A post of the writer with a photo and an attachment. */
const posted = async () => {
  const files = [await upload("cover", "photo.png", "image/png"), await upload("attachment", "notes.pdf", "application/pdf")] as const;
  const { id } = await savePost(f.db, "r-writer", "read-club", { categoryId: general, title: "With files", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Here" }] }] }, coverFileId: files[0], attachmentIds: [files[1]] });
  return { id: id!, files };
};
/** Who of the four gets both files; anyone else is told neither exists. */
const readers = async (files: readonly string[]) => {
  const out: string[] = [];
  for (const who of ["r-owner", "r-host", "r-writer", "r-member"]) {
    const results = await Promise.all(files.map((file) => communityFileUrl(f.db, storage, who, "read-club", file).then(() => 200, (error: { status?: number }) => error.status)));
    expect(new Set(results).size, `${who}: photo and attachment answer alike`).toBe(1);
    if (results[0] === 200) out.push(who); else expect(results[0], who).toBe(404);
  }
  return out;
};
/** Harvest takes a post down: a member reports it, then staff hide it. */
const takeDown = async (targetId: string) => {
  expect(await submitContentHarvestReport(f.db, "r-member", "read-club", { targetType: "post", targetId, reason: "spam" })).toBe("ok");
  await staffCommunityTakedown(f.db, "r-staff", { targetType: "post", targetId, hidden: true, reason: "Synthetic" });
};
const everyone = ["r-owner", "r-host", "r-writer", "r-member"], writerAndHosts = ["r-owner", "r-host", "r-writer"];

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  vi.stubEnv("BETTER_AUTH_URL", "https://app.harvest.test");
  vi.stubEnv("BETTER_AUTH_SECRET", "t".repeat(40));
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "r-owner", "Read Church", "church")).tenantId;
  club = (await createCommunity(f.db, "r-owner", tenant, { name: "Read club", slug: "read-club" })).id;
  const { version } = await getCommunity(f.db, "r-owner", tenant, club);
  const updated = await updateCommunity(f.db, "r-owner", tenant, club, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, "r-owner", tenant, club, { version: updated.version, published: true });
  for (const who of ["r-host", "r-writer", "r-member"]) await enterCommunity(f.db, who, "read-club", { rulesVersion: 0, adult: true });
  await f.admin.query("update community_memberships set role = 'moderator' where user_id = 'r-host' and community_id = $1", [club]);
  general = (await listCategories(f.db, "r-owner", tenant, club))[0].id;
  await f.admin.query("select public.platform_staff_grant('r-staff', 'admin', 'ops@harvest')");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("gives a visible post's files to every member", async () => {
  expect(await readers((await posted()).files)).toEqual(everyone);
});

it("gives a post Harvest took down only to its writer and the hosts", async () => {
  const post = await posted();
  await takeDown(post.id);
  expect(await readers(post.files)).toEqual(writerAndHosts);
});

it("gives a post held for review only to its writer and the hosts", async () => {
  const post = await posted();
  await f.admin.query("update community_posts set held_at = now(), held_reason = 'first_post' where id = $1", [post.id]);
  expect(await readers(post.files)).toEqual(writerAndHosts);
});

it("gives a post a host removed only to the hosts", async () => {
  const post = await posted();
  await moderate(f.db, "r-owner", "read-club", { action: "remove_post", targetId: post.id });
  expect(await readers(post.files)).toEqual(["r-owner", "r-host"]);
});

it("keeps the same rules once the community is archived", async () => {
  const seen = await posted(), held = await posted(), taken = await posted();
  await f.admin.query("update community_posts set held_at = now(), held_reason = 'first_post' where id = $1", [held.id]);
  await takeDown(taken.id);
  await archiveCommunity(f.db, "r-owner", tenant, club, { archived: true });
  expect(await readers(seen.files)).toEqual(everyone);
  expect(await readers(held.files)).toEqual(writerAndHosts);
  expect(await readers(taken.files)).toEqual(writerAndHosts);
});
