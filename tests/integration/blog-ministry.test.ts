import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase, bothOwners } from "../database";
import { users } from "../../src/db/schema";
import { createBlogPost, publicBlogMinistry, publicBlogMinistryPicture, saveBlogPost, changeBlogPostState, getBlogPost } from "../../src/server/blog";
import { createWorkspace } from "../../src/server/workspaces";

vi.mock("server-only", () => ({}));

// A public article names its ministry without a published page: the name, and a logo only where Settings shows it to everyone.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "bm-owner";

describe.each(bothOwners)("with %s", (_owner, ownerBypassesRowRules) => {
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true, ownerBypassesRowRules });
  await f.db.insert(users).values([{ id: owner, name: owner, email: `${owner}@example.invalid`, emailVerified: true }]);
  tenant = (await createWorkspace(f.db, owner, "Synthetic ministry", "church")).tenantId;
}, 120_000);
afterAll(async () => { await f?.close(); });

describe("the ministry behind a public article", () => {
  it("is named only behind a published article, with a logo only when that logo is public", async () => {
    const draft = await createBlogPost(f.db, owner, tenant);
    const { settings } = await getBlogPost(f.db, owner, tenant, draft.id);
    expect(await publicBlogMinistry(f.db, settings.handle)).toBeNull();
    const saved = await saveBlogPost(f.db, owner, tenant, draft.id, { version: draft.version, title: "Synthetic", slug: "synthetic", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic." }] }] } });
    await changeBlogPostState(f.db, owner, tenant, draft.id, { action: "publish", version: saved.version });
    expect(await publicBlogMinistry(f.db, settings.handle)).toEqual({ name: "Synthetic ministry", picture: false });
    const file = randomUUID();
    await f.admin.query("insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility) values ($1,$2,$3,$4,'Logo','image/png',10,$5,'ready','private')",
      [file, tenant, owner, `workspaces/${tenant}/files/${file}`, "a".repeat(64)]);
    await f.admin.query("insert into ministry_profiles (tenant_id) values ($1) on conflict do nothing", [tenant]);
    await f.admin.query("insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, 'logo', to_jsonb($2::text), 'staff')", [tenant, file]);
    expect(await publicBlogMinistryPicture(f.db, settings.handle)).toBeNull();
    await f.admin.query("update ministry_profile_fields set visibility = 'public' where tenant_id = $1 and field = 'logo'", [tenant]);
    // A public field of a profile that is not published is still not for everyone.
    expect(await publicBlogMinistry(f.db, settings.handle)).toEqual({ name: "Synthetic ministry", picture: false });
    await f.admin.query("update ministry_profiles set published = true where tenant_id = $1", [tenant]);
    expect(await publicBlogMinistry(f.db, settings.handle)).toEqual({ name: "Synthetic ministry", picture: true });
    expect(await publicBlogMinistryPicture(f.db, settings.handle)).toMatchObject({ mime: "image/png" });
    expect(await publicBlogMinistry(f.db, "no-such-blog")).toBeNull();
  });
});
});
