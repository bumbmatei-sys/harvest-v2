import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { createContact, listContacts } from "../../src/server/contacts";

// R4: the People list's Follow-ups chip is the `followUp` filter: people with an open follow-up case the caller can see. Owners see every open case, a member only
// the ones assigned to them, and a viewer none (the cases' own row policy). Synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>;
vi.mock("server-only", () => ({}));
const tenant = randomUUID(), owner = "r4-owner", member = "r4-member", viewer = "r4-viewer";
const people: Record<string, string> = {};
const names = async (user: string, filter = "follow_up~is~true") => (await listContacts(f.db, user, tenant, { f: [filter] })).rows.map((row) => row.name).sort();

beforeAll(async () => {
  f = await testDatabase();
  for (const id of [owner, member, viewer]) await f.admin.query("insert into users (id, name, email) values ($1, $2, $3)", [id, `Synthetic ${id}`, `${id}@example.invalid`]);
  await f.admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Follow-up ministry', $2)", [tenant, owner]);
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'viewer')", [tenant, owner, member, viewer]);
  for (const name of ["Ana Requested", "Ben Assigned To Member", "Cora Assigned To Owner", "Dan Closed", "Eve None"]) people[name] = (await createContact(f.db, owner, tenant, { name })).id;
  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    for (const [name, state, assignee] of [["Ana Requested", "requested", null], ["Ben Assigned To Member", "assigned", member], ["Cora Assigned To Owner", "attempted", owner], ["Dan Closed", "closed", null]] as const) {
      await client.query("insert into followup_cases (tenant_id, campaign_id, response_id, contact_id, state, assignee_id, assigned_at) values ($1, $2, $3, $4, $5, $6, $7)",
        [tenant, randomUUID(), randomUUID(), people[name], state, assignee, assignee ? new Date() : null]);
    }
  } finally { await client.query("set session_replication_role = origin"); client.release(); }
}, 180_000);
afterAll(async () => { await f?.close(); });

describe("the followUp person filter", () => {
  it("lists people with an open case for an owner, not closed ones or people without a case", async () => {
    expect(await names(owner)).toEqual(["Ana Requested", "Ben Assigned To Member", "Cora Assigned To Owner"]);
    expect(await names(owner, "follow_up~is~false")).toEqual(["Dan Closed", "Eve None"]);
  });
  it("shows a member only the cases assigned to them; a viewer cannot list people at all", async () => {
    expect(await names(member)).toEqual(["Ben Assigned To Member"]);
    expect(await names(viewer).then(() => 200, (error) => error?.status)).toBe(403);
  });
});
