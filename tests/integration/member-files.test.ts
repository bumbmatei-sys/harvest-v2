import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { leaveMinistry, removeMember } from "../../src/server/access";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createWorkspace, putMember } from "../../src/server/workspaces";

vi.mock("server-only", () => ({}));

// Someone who uploaded a file can still be removed, leave and delete their account. The file stays with the ministry, with no owner. Runs under a
// restricted migration owner, so row security applies to the definers that delete the membership.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "mf-owner", removed = "mf-removed", leaving = "mf-leaving", deleting = "mf-deleting";
const people = [owner, removed, leaving, deleting];

async function upload(user: string, retired = false) {
  const id = randomUUID();
  await f.admin.query(`insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, social_upload)
    values ($1, $2, $3, $4, 'Synthetic file', 'image/png', 10, $5, $6, $7)`,
  [id, tenant, user, `workspaces/${tenant}/files/${id}`, "a".repeat(64), retired ? "pending" : "uploaded", retired]);
  if (retired) await f.admin.query("update files set social_retired_at = now() where id = $1", [id]);
  return id;
}
const file = async (id: string) => (await f.admin.query("select tenant_id, owner_id from files where id = $1", [id])).rows[0];
const member = async (user: string) => (await f.admin.query("select 1 from workspace_members where tenant_id = $1 and user_id = $2", [tenant, user])).rowCount === 1;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic ministry", "church")).tenantId;
  for (const id of [removed, leaving, deleting]) await putMember(f.db, owner, tenant, `${id}@example.invalid`, "member");
}, 120_000);
afterAll(async () => { await f?.close(); });

const ways = [
  ["removed from the ministry", removed, () => removeMember(f.db, owner, tenant, removed)],
  ["leaving the ministry", leaving, () => leaveMinistry(f.db, leaving, tenant)],
  ["deleting the account", deleting, () => deleteMyAccount(f.db, deleting, new Date(), { confirm: "DELETE" }, null)],
] as const;

it.each(ways)("works for someone who uploaded a file: %s", async (_name, user, go) => {
  const plain = await upload(user), retired = await upload(user, true), other = await upload(owner);
  await go();
  expect(await member(user)).toBe(false);
  expect(await file(plain)).toEqual({ tenant_id: tenant, owner_id: null });
  expect(await file(retired)).toEqual({ tenant_id: tenant, owner_id: null });
  expect(await file(other)).toEqual({ tenant_id: tenant, owner_id: owner });
});

// A link to a membership with no deletion rule blocks removing, leaving and account deletion for whoever it points at.
it("no link to a membership lacks a deletion rule, other than the ones a trigger clears first", async () => {
  const { rows } = await f.admin.query(`select c.conrelid::regclass::text || '.' || (select string_agg(a.attname, ',' order by k.ord)
      from unnest(c.conkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as link
    from pg_constraint c where c.contype = 'f' and c.confrelid = 'public.workspace_members'::regclass and c.confdeltype in ('a', 'r') order by 1`);
  // followup_cases: workspace_member_followup_revoke (0048, 0052) returns the person's cases to the queue before the membership goes.
  expect(rows.map((row) => row.link)).toEqual(["followup_cases.tenant_id,assignee_id"]);
  const trigger = await f.admin.query("select 1 from pg_trigger where tgname = 'workspace_member_followup_revoke' and tgrelid = 'public.workspace_members'::regclass");
  expect(trigger.rowCount).toBe(1);
  // Links to the account itself do not block: account deletion keeps the row, scrubbed. This fails if that ever changes.
  const erase = await f.admin.query("select pg_get_functiondef('public.account_delete(text)'::regprocedure) as body");
  expect(erase.rows[0].body).not.toMatch(/DELETE FROM public\.users\b/i);
});
