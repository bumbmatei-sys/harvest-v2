import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { createDoc, getDoc, listDocs } from "../../src/server/docs";
import { exportDoc, listAttachments } from "../../src/server/docs-io";
import { getSharing, removeShare, setAccess, setShare } from "../../src/server/docs-sharing";
import { bioChoices } from "../../src/server/link-in-bio";
import { listMyListings } from "../../src/server/discover/owner";
import { withTenant } from "../../src/server/tenancy";

// "Owners and admins can see private docs": everyone else only as the writer or through a share, whatever their Office access says (0446).
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, secret: string;
const people = { owner: "p-owner", admin: "p-admin", writer: "p-writer", member: "p-member", viewer: "p-viewer", manager: "p-manager", looker: "p-looker", website: "p-website", guest: "p-guest", shared: "p-shared" };
const stored: Record<keyof typeof people, string> = { owner: "owner", admin: "admin", writer: "member", member: "member", viewer: "viewer", manager: "collaborator", looker: "collaborator", website: "collaborator", guest: "guest", shared: "collaborator" };
const grants: [keyof typeof people, string, string][] = [["manager", "office", "manage"], ["looker", "office", "view"], ["shared", "office", "manage"], ["website", "website", "manage"], ["website", "catalog", "manage"], ["website", "office", "view"]];
const q = (text: string, values?: unknown[]) => f.admin.query(text, values);
const titles = async (user: string, query: Record<string, unknown> = {}) => (await listDocs(f.db, user, tenant, query)).docs.map((d) => d.title).sort();

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(Object.values(people).map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, people.owner, "Private docs", "church")).tenantId;
  for (const key of Object.keys(people) as (keyof typeof people)[]) if (key !== "owner") await q("insert into workspace_members (tenant_id, user_id, role_id) values ($1,$2,$3)", [tenant, people[key], stored[key]]);
  for (const [who, area, level] of grants) await q("insert into workspace_member_access (tenant_id, user_id, area, level, granted_by) values ($1,$2,$3,$4,$5)", [tenant, people[who], area, level, people.owner]);
  secret = (await createDoc(f.db, people.writer, tenant, { title: "Secret plan" })).id;
  await createDoc(f.db, people.manager, tenant, { title: "Manager's own" });
  await setShare(f.db, people.writer, tenant, secret, { userId: people.shared, role: "view" });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("shows a private doc to its writer, the people it is shared with, owners and admins, and to nobody else", async () => {
  for (const user of [people.owner, people.admin, people.writer, people.shared]) {
    expect(await titles(user)).toContain("Secret plan");
    expect(await titles(user, { q: "secret" })).toEqual(["Secret plan"]);
    expect((await getDoc(f.db, user, tenant, secret)).doc.title).toBe("Secret plan");
  }
  for (const user of [people.member, people.viewer, people.manager, people.looker, people.website, people.guest]) {
    expect(await titles(user)).not.toContain("Secret plan");
    await expect(getDoc(f.db, user, tenant, secret)).rejects.toMatchObject({ status: 404 });
    await expect(exportDoc(f.db, user, tenant, secret, { format: "markdown", scope: "doc" })).rejects.toMatchObject({ status: 404 });
    await expect(listAttachments(f.db, user, tenant, secret)).rejects.toMatchObject({ status: 404 });
    await expect(getSharing(f.db, user, tenant, secret)).rejects.toMatchObject({ status: 404 });
  }
  // Their own private doc is still theirs.
  expect(await titles(people.manager)).toEqual(["Manager's own"]);
});

it("holds in the database: a manager reads no page or share of it and can't give themselves one", async () => {
  const count = (user: string, table: string) => withTenant(f.db, user, tenant, "docs:read", async (tx) =>
    (await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(table)} where ${sql.identifier(table === "docs" ? "id" : "doc_id")} = ${secret}::uuid`)).rows[0].n);
  for (const table of ["docs", "doc_pages", "doc_shares"]) expect([table, await count(people.manager, table)]).toEqual([table, 0]);
  expect(await count(people.admin, "doc_shares")).toBe(1);
  await expect(withTenant(f.db, people.manager, tenant, "docs:read", (tx) => tx.execute(sql`insert into doc_shares (tenant_id, doc_id, owner_id, user_id, role, created_by)
    values (${tenant}::uuid, ${secret}::uuid, ${people.writer}, ${people.manager}, 'edit', ${people.manager})`))).rejects.toThrow();
});

it("gives a manager it is shared with only what the share gives", async () => {
  const seen = await getDoc(f.db, people.shared, tenant, secret);
  expect([seen.rights.read, seen.rights.write, seen.rights.manage]).toEqual([true, false, false]);
  await expect(setShare(f.db, people.shared, tenant, secret, { userId: people.member, role: "view" })).rejects.toMatchObject({ status: 403 });
  await expect(setAccess(f.db, people.shared, tenant, secret, { visibility: "ministry" })).rejects.toMatchObject({ status: 403 });
  // Even with an edit share they change the text, not who can reach it.
  await setShare(f.db, people.writer, tenant, secret, { userId: people.shared, role: "edit" });
  expect((await getDoc(f.db, people.shared, tenant, secret)).rights).toMatchObject({ write: true, manage: false });
  await expect(removeShare(f.db, people.shared, tenant, secret, people.writer)).rejects.toMatchObject({ status: 403 });
  await expect(withTenant(f.db, people.shared, tenant, "docs:read", (tx) => tx.execute(sql`update docs set visibility = 'ministry' where id = ${secret}::uuid`))).rejects.toThrow();
});

it("leaves ministry docs as they were: a manager manages them, but can't hide someone else's from themselves", async () => {
  const open = (await createDoc(f.db, people.writer, tenant, { title: "Team notes" })).id;
  await setAccess(f.db, people.writer, tenant, open, { visibility: "ministry" });
  expect((await getDoc(f.db, people.manager, tenant, open)).rights.manage).toBe(true);
  await setShare(f.db, people.manager, tenant, open, { userId: people.member, role: "comment" });
  await expect(setAccess(f.db, people.manager, tenant, open, { visibility: "private" })).rejects.toMatchObject({ status: 403 });
  await setAccess(f.db, people.admin, tenant, open, { visibility: "private" });
  await expect(getDoc(f.db, people.manager, tenant, open)).rejects.toMatchObject({ status: 404 });
});

it("names unpublished communities only to people with community rights", async () => {
  await createCommunity(f.db, people.owner, tenant, { name: "Not announced yet", slug: "not-announced" });
  const names = async (user: string) => ({
    picker: (await bioChoices(f.db, user, tenant)).communities.map((c) => c.name),
    listings: (await listMyListings(f.db, user, tenant, { enabled: true, now: () => new Date() })).items.filter((i) => i.type === "community").map((i) => i.name),
  });
  for (const user of [people.owner, people.admin]) expect(await names(user)).toEqual({ picker: ["Not announced yet"], listings: ["Not announced yet"] });
  expect(await names(people.website)).toEqual({ picker: [], listings: [] });
  await q("insert into workspace_member_access (tenant_id, user_id, area, level, granted_by) values ($1,$2,'communities','view',$3)", [tenant, people.website, people.owner]);
  expect(await names(people.website)).toEqual({ picker: ["Not announced yet"], listings: ["Not announced yet"] });
  for (const user of [people.member, people.viewer, people.looker, people.guest]) await expect(bioChoices(f.db, user, tenant)).rejects.toMatchObject({ status: 403 });
});
