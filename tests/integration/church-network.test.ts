import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { acceptChurchLink, churchNetworkSummary, listChurchLinks, requestChurchLink, unlinkChurch } from "../../src/server/church-network";
import { createContact, getContact } from "../../src/server/contacts";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

const parentOwner = "network-parent", childOwner = "network-child", childAdmin = "network-admin", otherOwner = "network-other";
let f: Awaited<ReturnType<typeof testDatabase>>, parent: string, child: string, other: string, contactId: string;
const publicName = (name: string, visibility = "public", published = true) =>
  ({ version: 0, published, fields: { name: { value: name, visibility } }, locations: [] });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([parentOwner, childOwner, childAdmin, otherOwner].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
  parent = (await createWorkspace(f.db, parentOwner, "Parent fixture", "church")).tenantId;
  child = (await createWorkspace(f.db, childOwner, "Child fixture", "church")).tenantId;
  other = (await createWorkspace(f.db, otherOwner, "Other fixture", "church")).tenantId;
  await saveMinistryProfile(f.db, parentOwner, parent, publicName("Parent Public Name"));
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'admin')", [child, childAdmin]);
  contactId = (await createContact(f.db, childOwner, child, { name: "Private Synthetic Contact", email: "private@example.invalid" })).id;
  await f.admin.query(`insert into campaigns (tenant_id, owner_user_id, type, status, name, idempotency_key, fingerprint) values
    ($1, $2, 'local_outreach', 'active', 'Child outreach', 'network-a', repeat('a', 64)),
    ($1, $2, 'local_outreach', 'draft', 'Child draft', 'network-b', repeat('b', 64)),
    ($1, $2, 'conference', 'active', 'Child conference', 'network-c', repeat('c', 64))`, [child, childOwner]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("requires explicit acceptance from the child owner and shares only the fixed aggregate", async () => {
  const link = await requestChurchLink(f.db, parentOwner, parent, { childId: child });
  expect(link).toEqual({ id: expect.any(String), parentId: parent, childId: child, status: "pending" });
  expect(await requestChurchLink(f.db, parentOwner, parent, { childId: child })).toEqual(link);
  // The child sees the requester's public name. The child has no public profile, so the parent sees null.
  expect(await listChurchLinks(f.db, childOwner, child)).toEqual({ links: [{ ...link, counterpartName: "Parent Public Name" }] });
  expect(await listChurchLinks(f.db, parentOwner, parent)).toEqual({ links: [{ ...link, counterpartName: null }] });
  await expect(churchNetworkSummary(f.db, parentOwner, parent, link.id)).rejects.toMatchObject({ status: 404 });
  await expect(acceptChurchLink(f.db, childAdmin, child, link.id, { accept: true })).rejects.toMatchObject({ status: 404 });
  await expect(acceptChurchLink(f.db, parentOwner, parent, link.id, { accept: true })).rejects.toMatchObject({ status: 404 });
  expect(() => acceptChurchLink(f.db, childOwner, child, link.id, { accept: false })).toThrow();
  await expect(acceptChurchLink(f.db, childOwner, child, link.id, { accept: true })).resolves.toMatchObject({ status: "linked" });
  expect(await churchNetworkSummary(f.db, parentOwner, parent, link.id)).toEqual({ ...link, status: "linked", activeOutreachCampaigns: 1 });
  await expect(churchNetworkSummary(f.db, childOwner, child, link.id)).rejects.toMatchObject({ status: 404 });
  await expect(getContact(f.db, parentOwner, child, contactId)).rejects.toMatchObject({ status: 403 });
  const direct = await withUser(f.db, parentOwner, async tx => {
    await tx.execute(sql`select set_config('app.church_network_child', ${child}, true)`);
    return tx.execute(sql`select id from public.contacts where tenant_id = ${child}`);
  });
  expect(direct.rows).toEqual([]);
  await expect(f.workerPool.query("select * from public.church_network_links")).rejects.toMatchObject({ code: "42501" });

  await expect(unlinkChurch(f.db, childOwner, child, link.id)).resolves.toMatchObject({ status: "unlinked" });
  await expect(churchNetworkSummary(f.db, parentOwner, parent, link.id)).rejects.toMatchObject({ status: 404 });
  expect(await listChurchLinks(f.db, parentOwner, parent)).toEqual({ links: [] });
  expect((await f.admin.query("select unlinked_by, unlinked_at from church_network_links where id = $1", [link.id])).rows)
    .toEqual([{ unlinked_by: childOwner, unlinked_at: expect.any(Date) }]);

  const next = await requestChurchLink(f.db, parentOwner, parent, { childId: child });
  expect(next.id).not.toBe(link.id);
  await acceptChurchLink(f.db, childOwner, child, next.id, { accept: true });
  await unlinkChurch(f.db, parentOwner, parent, next.id);
  await expect(churchNetworkSummary(f.db, parentOwner, parent, next.id)).rejects.toMatchObject({ status: 404 });
});

it("requires the requesting ministry to have a published public name, when asking and when accepted", async () => {
  // No profile, then an unpublished profile, both count as no public name. (Publishing already requires a public name.)
  await expect(requestChurchLink(f.db, otherOwner, other, { childId: child })).rejects.toMatchObject({ status: 409 });
  await saveMinistryProfile(f.db, otherOwner, other, publicName("Unpublished Name", "public", false));
  await expect(requestChurchLink(f.db, otherOwner, other, { childId: child })).rejects.toMatchObject({ status: 409 });
  expect((await f.admin.query("select count(*)::int as n from church_network_links where parent_id = $1", [other])).rows).toEqual([{ n: 0 }]);

  await saveMinistryProfile(f.db, otherOwner, other, { ...publicName("Other Public Name"), version: 2 });
  const link = await requestChurchLink(f.db, otherOwner, other, { childId: child });
  expect((await listChurchLinks(f.db, childOwner, child)).links).toContainEqual({ ...link, counterpartName: "Other Public Name" });

  // The requester unpublishes after asking: the child sees no name and can't accept.
  await saveMinistryProfile(f.db, otherOwner, other, { version: 3, published: false });
  expect((await listChurchLinks(f.db, childOwner, child)).links).toContainEqual({ ...link, counterpartName: null });
  await expect(acceptChurchLink(f.db, childOwner, child, link.id, { accept: true })).rejects.toMatchObject({ status: 409 });
  expect((await f.admin.query("select accepted_at from church_network_links where id = $1", [link.id])).rows).toEqual([{ accepted_at: null }]);

  await saveMinistryProfile(f.db, otherOwner, other, { version: 4, published: true });
  await expect(acceptChurchLink(f.db, childOwner, child, link.id, { accept: true })).resolves.toMatchObject({ status: "linked" });
  await unlinkChurch(f.db, childOwner, child, link.id);
});

it("keeps the name flag out of reach of the application", async () => {
  const rows = await withUser(f.db, childOwner, async tx => {
    await tx.execute(sql`select set_config('app.church_network_names', 'on', true)`);
    return (await tx.execute(sql`select value from public.ministry_profile_fields where tenant_id = ${parent}`)).rows;
  });
  expect(rows).toEqual([]);
  await expect(withUser(f.db, childOwner, tx => tx.execute(sql`select public.church_network_public_name(${parent}::uuid)`)))
    .rejects.toMatchObject({ cause: { code: "42501" } });
});
