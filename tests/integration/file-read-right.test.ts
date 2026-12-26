import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { createDoc } from "../../src/server/docs";
import { createBlogPost, saveBlogPost } from "../../src/server/blog";
import { createCampaign } from "../../src/server/campaigns";
import { attachFile } from "../../src/server/docs-io";
import { setShare } from "../../src/server/docs-sharing";
import { fileDownload, filePicture } from "../../src/server/files/service";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { createWorkspace, putMember } from "../../src/server/workspaces";

vi.mock("server-only", () => ({}));

// Knowing a file's id is not the right to read it: the download and picture addresses ask for the same Files right as the list, and keep the other
// ways a person legitimately reaches a file. Runs under a restricted migration owner.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "fr-owner", member = "fr-member", viewer = "fr-viewer", guest = "fr-guest", helper = "fr-helper", admin = "fr-admin";
const storage = { presignDownload: async (key: string) => `signed:${key}` } as unknown as StorageAdapter;

async function file(by = owner, visibility = "private") {
  const id = randomUUID();
  await f.admin.query("insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility) values ($1,$2,$3,$4,'Synthetic','image/png',10,$5,'ready',$6)",
    [id, tenant, by, `workspaces/${tenant}/files/${id}`, "a".repeat(64), visibility]);
  return id;
}
/** Both addresses that hand over a ministry file by its id. */
async function reads(user: string, id: string) {
  const results = await Promise.allSettled([fileDownload(f.db, storage, user, tenant, id), filePicture(f.db, storage, user, tenant, id)]);
  const codes = results.map((result) => result.status === "fulfilled" ? 200 : (result.reason as { status?: number }).status ?? String(result.reason));
  expect(codes[0]).toBe(codes[1]);
  return codes[0];
}
const give = (user: string, grants: Record<string, string>) => changeMemberAccess(f.db, owner, tenant, { userId: user, role: "collaborator", grants });

beforeAll(async () => {
  vi.stubEnv("HARVEST_DOCS", "enabled");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, member, viewer, guest, helper, admin].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic ministry", "church")).tenantId;
  for (const [id, role] of [[member, "member"], [viewer, "viewer"], [admin, "admin"], [guest, "viewer"], [helper, "viewer"]] as const) await putMember(f.db, owner, tenant, `${id}@example.invalid`, role);
  await changeMemberAccess(f.db, owner, tenant, { userId: guest, role: "guest" });
  await give(helper, { crm: "view" });
}, 120_000);
afterAll(async () => { await f?.close(); vi.unstubAllEnvs(); });

describe("reading a ministry file by its id", () => {
  it("is refused to a guest and to a collaborator without Files, and kept for the roles that see the list", async () => {
    const id = await file();
    for (const user of [owner, admin, member, viewer]) expect(await reads(user, id), user).toBe(200);
    for (const user of [guest, helper]) expect(await reads(user, id), user).toBe(404);
  });
  it("refuses a lowered admin at the next request", async () => {
    const id = await file();
    expect(await reads(admin, id)).toBe(200);
    await changeMemberAccess(f.db, owner, tenant, { userId: admin, role: "guest" });
    expect(await reads(admin, id)).toBe(404);
    await changeMemberAccess(f.db, owner, tenant, { userId: admin, role: "admin" });
  });
  it("keeps a person's own upload and a file that is public anyway", async () => {
    expect(await reads(guest, await file(guest))).toBe(200);
    expect(await fileDownload(f.db, storage, guest, tenant, await file(owner, "public"))).toMatchObject({ expiresIn: null });
  });
  it("keeps the attachment and the page cover of a document shared with them, and nothing of one that is not", async () => {
    const attached = await file(), cover = await file(), other = await file();
    const doc = await createDoc(f.db, owner, tenant, { title: "Shared" }) as { id: string };
    const hidden = await createDoc(f.db, owner, tenant, { title: "Not shared" }) as { id: string };
    await attachFile(f.db, owner, tenant, doc.id, { fileId: attached });
    await attachFile(f.db, owner, tenant, hidden.id, { fileId: other });
    await f.admin.query("update doc_pages set style = jsonb_build_object('coverFileId', $1::text) where doc_id = $2", [cover, doc.id]);
    expect(await reads(guest, attached)).toBe(404);
    await setShare(f.db, owner, tenant, doc.id, { userId: guest, role: "view" });
    expect(await reads(guest, attached)).toBe(200);
    expect(await reads(guest, cover)).toBe(200);
    expect(await reads(guest, other)).toBe(404);
  });
  it.each([
    ["a project's file", { campaigns: "view" }, async (id: string) => {
      const campaign = (await createCampaign(f.db, owner, tenant, { name: "Synthetic project", type: "conference" }, randomUUID())).id;
      await f.admin.query("insert into campaign_links (tenant_id, campaign_id, file_id, created_by) values ($1,$2,$3,$4)", [tenant, campaign, id, owner]);
    }],
    ["an article's cover", { website: "manage" }, async (id: string) => {
      const draft = await createBlogPost(f.db, owner, tenant);
      await saveBlogPost(f.db, owner, tenant, draft.id, { version: draft.version, title: "Synthetic article", slug: `a-${id.slice(0, 8)}`, coverFileId: id, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic." }] }] } });
    }],
    ["a course cover the catalog manager attaches", { catalog: "manage" }, async () => undefined],
  ] as const)("keeps %s for the collaborator who works there", async (_name, grants, attach) => {
    const id = await file();
    await give(helper, { crm: "view" });
    expect(await reads(helper, id)).toBe(404);
    await attach(id);
    await give(helper, grants);
    expect(await reads(helper, id)).toBe(200);
  });
});
