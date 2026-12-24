import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { GET as churchNetworkRoute } from "../../src/app/api/workspaces/[tenantId]/church-network/route";
import { users } from "../../src/db/schema";
import { acceptChurchLink, churchNetworkSummary, listChurchLinks, requestChurchLink, unlinkChurch } from "../../src/server/church-network";
import { createContact, getContact } from "../../src/server/contacts";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { callAs } from "../helpers/definer-call";

vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
vi.mock("../../src/server/auth-instance", () => ({
  getAuth: () => ({ api: { getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-user");
    return id ? { user: { id } } : null;
  } } }),
}));

const parentOwner = "network-parent", childOwner = "network-child", childAdmin = "network-admin", otherOwner = "network-other";
let f: Awaited<ReturnType<typeof testDatabase>>, parent: string, child: string, other: string, contactId: string;
const publicName = (name: string, visibility = "public", published = true) =>
  ({ version: 0, published, fields: { name: { value: name, visibility } }, locations: [] });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([parentOwner, childOwner, childAdmin, otherOwner].map(id => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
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
  const getLinks = (actor: string, tenantId: string) => churchNetworkRoute(
    new Request(`https://example.invalid/api/workspaces/${tenantId}/church-network`, { headers: { "x-test-user": actor } }),
    { params: Promise.resolve({ tenantId }) },
  );
  const pending = await getLinks(childOwner, child);
  expect(pending.status).toBe(200);
  const { links: [pendingLink] } = await pending.json();
  expect(pendingLink).toEqual({ ...link, counterpartName: "Parent Public Name", requestedAt: expect.any(String), linkedAt: null });
  const { rows: [storedRequest] } = await f.admin.query("select requested_at from church_network_links where id = $1", [link.id]);
  expect(new Date(pendingLink.requestedAt)).toEqual(storedRequest.requested_at);
  expect(await listChurchLinks(f.db, parentOwner, parent)).toEqual({ links: [{ ...pendingLink, counterpartName: null }] });
  expect((await getLinks(otherOwner, child)).status).toBe(404);
  expect((await getLinks(childAdmin, child)).status).toBe(404);
  expect(await (await getLinks(otherOwner, other)).json()).toEqual({ links: [] });
  await expect(churchNetworkSummary(f.db, parentOwner, parent, link.id)).rejects.toMatchObject({ status: 404 });
  await expect(acceptChurchLink(f.db, childAdmin, child, link.id, { accept: true })).rejects.toMatchObject({ status: 404 });
  await expect(acceptChurchLink(f.db, parentOwner, parent, link.id, { accept: true })).rejects.toMatchObject({ status: 404 });
  expect(() => acceptChurchLink(f.db, childOwner, child, link.id, { accept: false })).toThrow();
  await expect(acceptChurchLink(f.db, childOwner, child, link.id, { accept: true })).resolves.toMatchObject({ status: "linked" });
  const linked = await getLinks(parentOwner, parent);
  expect(linked.status).toBe(200);
  const { links: [linkedLink] } = await linked.json();
  expect(linkedLink).toEqual({ ...pendingLink, status: "linked", counterpartName: null, linkedAt: expect.any(String) });
  const { rows: [storedAcceptance] } = await f.admin.query("select accepted_at from church_network_links where id = $1", [link.id]);
  expect(new Date(linkedLink.linkedAt)).toEqual(storedAcceptance.accepted_at);
  expect(await listChurchLinks(f.db, childOwner, child)).toEqual({ links: [{ ...linkedLink, counterpartName: "Parent Public Name" }] });
  expect((await getLinks(otherOwner, parent)).status).toBe(404);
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
  expect((await listChurchLinks(f.db, childOwner, child)).links).toContainEqual(expect.objectContaining({ ...link, counterpartName: "Other Public Name" }));

  // The requester unpublishes after asking: the child sees no name and can't accept.
  await saveMinistryProfile(f.db, otherOwner, other, { version: 3, published: false });
  expect((await listChurchLinks(f.db, childOwner, child)).links).toContainEqual(expect.objectContaining({ ...link, counterpartName: null }));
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

it("restores transaction-local scope after both the allowed and refused list reads", async () => {
  await withUser(f.db, parentOwner, async tx => {
    await tx.execute(sql`select set_config('app.access_tenant', ${other}, true),
      set_config('app.church_network_names', 'previous', true), set_config('app.tenant_id', ${child}, true)`);
    for (const tenant of [parent, other]) {
      const { rows: [result] } = await tx.execute(sql`select public.church_network_invitations(${tenant}::uuid) as data`);
      expect(result.data).toEqual(tenant === parent ? [] : null);
      const { rows } = await tx.execute(sql`select current_setting('app.user_id') as actor,
        current_setting('app.access_tenant') as access, current_setting('app.church_network_names') as names,
        current_setting('app.tenant_id') as tenant`);
      expect(rows).toEqual([{ actor: parentOwner, access: other, names: "previous", tenant: child }]);
    }
  });
});

it("answers nothing from the function to a ministry that is not part of the link, or to a person who does not own the one named", async () => {
  const link = await requestChurchLink(f.db, parentOwner, parent, { childId: other });
  const ask = async (user: string, tenantId: string, action: string, target: string) =>
    (await callAs<{ data: unknown }>(f.db, { user }, sql`select public.church_network(${tenantId}::uuid, ${action}, ${target}::uuid) as data`))[0].data;
  // Controls: the requester may ask again, and the invited ministry's owner may end it.
  expect(await ask(parentOwner, parent, "request", other)).toMatchObject({ id: link.id });
  expect(await ask(otherOwner, other, "unlink", link.id)).toMatchObject({ id: link.id, status: "unlinked" });
  for (const action of ["accept", "unlink", "count"]) {
    // Naming a ministry one does not own, and naming one's own with someone else's link.
    expect([action, await ask(childOwner, parent, action, link.id), await ask(childOwner, other, action, link.id), await ask(childOwner, child, action, link.id)])
      .toEqual([action, null, null, null]);
  }
  expect(await ask(childOwner, parent, "request", child)).toBeNull();
  expect((await f.admin.query("select accepted_at, unlinked_at from church_network_links where id = $1", [link.id])).rows).toEqual([{ accepted_at: null, unlinked_at: null }]);
});
