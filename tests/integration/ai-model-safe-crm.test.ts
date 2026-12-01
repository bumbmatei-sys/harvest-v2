import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { describeModelSafeCrmTools, MODEL_SAFE_SEARCH_CAP, readModelSafeCrm } from "../../src/server/ai/model-safe-crm";
import { createCompany } from "../../src/server/companies";
import { createContact, eraseContact, linkCompany, recordConsent } from "../../src/server/contacts";
import { recordAssociation } from "../../src/server/crm-associations";
import { createFieldDefinition, patchRecordFields } from "../../src/server/crm-fields";
import { createNote, createTask } from "../../src/server/crm-tasks";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let ministry: string, foreign: string, person: string, organization: string, task: string;
const owner = "safe-owner", member = "safe-member", admin = "safe-admin", viewer = "safe-viewer", outsider = "safe-outsider";
const email = (user: string) => `${user}@example.invalid`;
const read = (userId: string, name: string, raw: unknown, workspaceId = ministry) =>
  readModelSafeCrm({ db: fixture.db, userId, workspaceId }, name, raw);

beforeAll(async () => {
  fixture = await testDatabase();
  await fixture.db.insert(users).values([owner, member, admin, viewer, outsider].map((id) => ({ id, email: email(id), name: id })));
  ministry = (await createWorkspace(fixture.db, owner, "Synthetic CRM A")).tenantId;
  foreign = (await createWorkspace(fixture.db, outsider, "Synthetic CRM B")).tenantId;
  await putMember(fixture.db, owner, ministry, email(member), "member");
  await putMember(fixture.db, owner, ministry, email(admin), "admin");
  await putMember(fixture.db, owner, ministry, email(viewer), "viewer");
  organization = (await createCompany(fixture.db, owner, ministry, {
    name: "Synthetic Chapel", domain: "secret-domain.example.invalid", description: "SECRET-ORG-BODY",
  })).id;
  const created = await createContact(fixture.db, owner, ministry, {
    name: "Synthetic Ana", email: "secret-email@example.invalid", phone: "+12025550173", social: "secret-handle", notes: "SECRET-PRIVATE-NOTES",
  });
  person = created.id;
  await linkCompany(fixture.db, owner, ministry, person, { companyId: organization, title: "SECRET-LINK-TITLE", isPrimary: true });
  const field = await createFieldDefinition(fixture.db, owner, ministry, { objectType: "person", label: "Synthetic private detail", type: "text" });
  await patchRecordFields(fixture.db, owner, ministry, "person", person, { version: created.version, values: { [field.key]: "SECRET-CUSTOM-FIELD" } });
  await recordConsent(fixture.db, owner, ministry, person, {
    purpose: "messaging", channel: "email", status: "granted", noticeVersion: "notice-v1", source: "SECRET-CONSENT-SOURCE", evidence: "SECRET-CONSENT-EVIDENCE",
  });
  await recordAssociation(fixture.db, owner, ministry, {
    source: "form", kind: "form_submission", purpose: "messaging", contactId: person, summary: "SECRET-ACTIVITY", payload: { raw: "SECRET-ACTIVITY-PAYLOAD" },
  });
  await createNote(fixture.db, owner, ministry, { target: "person", targetId: person, body: "SECRET-NOTE-BODY" });
  task = (await createTask(fixture.db, member, ministry, {
    title: "SECRET-TASK-TITLE", body: "SECRET-TASK-BODY", priority: "high", assigneeUserId: member, contactId: person,
  })).id;
});

afterAll(async () => { await fixture?.close(); });

describe("model-safe CRM profile", () => {
  it.each([member, admin, owner])("returns exactly the approved Person projection for %s", async (actor) => {
    const expected = { record: { kind: "person", id: person }, displayName: "Synthetic Ana", primaryOrganization: { kind: "organization", id: organization } };
    expect(await read(actor, "crm_search_people", { query: "Ana" })).toEqual({ total: 1, page: 1, people: [expected] });
    expect(await read(actor, "crm_get_person", { personId: person })).toEqual(expected);
  });

  it("limits viewers and keeps every model-facing output free of fixture secrets", async () => {
    await expect(read(viewer, "crm_search_people", {})).rejects.toMatchObject({ status: 403 });
    await expect(read(viewer, "crm_get_person", { personId: person })).rejects.toMatchObject({ status: 403 });
    const outputs = await Promise.all([
      read(member, "crm_search_people", {}),
      read(member, "crm_get_person", { personId: person }),
      read(viewer, "crm_search_organizations", {}),
      read(viewer, "crm_get_organization", { organizationId: organization }),
      read(member, "crm_list_my_tasks", {}),
    ]);
    const orgRef = { record: { kind: "organization", id: organization }, displayName: "Synthetic Chapel" };
    expect(outputs[2]).toEqual({ total: 1, page: 1, organizations: [orgRef] });
    expect(outputs[3]).toEqual(orgRef);
    expect(outputs[4]).toEqual({ total: 1, page: 1, tasks: [{ record: { kind: "task", id: task }, status: "open", priority: "high", dueAt: null }] });
    for (const output of outputs) {
      expect(JSON.stringify(output)).not.toMatch(/secret|example\.invalid|12025550173/i);
    }
    for (const actor of [viewer, owner, admin]) {
      expect(await read(actor, "crm_list_my_tasks", {})).toEqual({ total: 0, page: 1, tasks: [] });
    }
  });

  it("does not match private contact identifiers or Organization domains", async () => {
    for (const query of ["secret-email", "12025550173", "secret-handle", "Synthetic Chapel"]) {
      expect(await read(member, "crm_search_people", { query })).toEqual({ total: 0, page: 1, people: [] });
    }
    expect(await read(viewer, "crm_search_organizations", { query: "secret-domain" })).toEqual({ total: 0, page: 1, organizations: [] });
  });

  it("omits a contact identifier pasted into a display name", async () => {
    const pasted = await createContact(fixture.db, owner, ministry, { name: "pasted-secret@example.invalid" });
    expect(await read(member, "crm_get_person", { personId: pasted.id })).toEqual({
      record: { kind: "person", id: pasted.id }, displayName: null, primaryOrganization: null,
    });
  });

  it("gives hidden names no effect on matches, counts or order", async () => {
    const hidden = await createContact(fixture.db, owner, ministry, { name: "Zed 0712345678" });
    await createContact(fixture.db, owner, ministry, { name: "Zed Visible" });
    const hiddenOrg = await createCompany(fixture.db, owner, ministry, { name: "Zed 0712345678 Org" });
    // Every prefix of the hidden value behaves as if the record had no name at all.
    for (const query of ["Zed 0", "Zed 07", "0712345678", "Zed 0712345678"]) {
      expect(await read(member, "crm_search_people", { query })).toEqual({ total: 0, page: 1, people: [] });
      expect(await read(member, "crm_search_organizations", { query })).toEqual({ total: 0, page: 1, organizations: [] });
    }
    const zed = await read(member, "crm_search_people", { query: "Zed" });
    expect(zed).toMatchObject({ total: 1, people: [{ displayName: "Zed Visible" }] });
    expect(JSON.stringify(zed)).not.toContain(hidden.id);
    expect(JSON.stringify(await read(member, "crm_search_organizations", { query: "Zed" }))).not.toContain(hiddenOrg.id);
  });

  it("pages filtered results and refuses searches broader than the cap", async () => {
    for (let n = 0; n < 25; n++) await createCompany(fixture.db, owner, ministry, { name: `Paging Synthetic ${String(n).padStart(2, "0")}` });
    await createCompany(fixture.db, owner, ministry, { name: "Paging Synthetic 0712345678" });
    const first = await read(member, "crm_search_organizations", { query: "Paging Synthetic" });
    const second = await read(member, "crm_search_organizations", { query: "Paging Synthetic", page: 2 });
    expect(first).toMatchObject({ total: 25, page: 1 });
    expect((first as { organizations: unknown[] }).organizations).toHaveLength(20);
    expect(second).toMatchObject({ total: 25, page: 2, organizations: [{ displayName: "Paging Synthetic 20" }, {}, {}, {}, {}] });
    for (let n = 0; n <= MODEL_SAFE_SEARCH_CAP; n += 50) {
      await Promise.all(Array.from({ length: Math.min(50, MODEL_SAFE_SEARCH_CAP + 1 - n) }, (_, i) =>
        createCompany(fixture.db, owner, ministry, { name: `Broad Synthetic ${n + i}` })));
    }
    await expect(read(member, "crm_search_organizations", { query: "Broad Synthetic" })).rejects.toMatchObject({ status: 400 });
  });

  it("describes exactly the profile it dispatches, filtered by role", async () => {
    const names = (tools: { name: string }[]) => tools.map((tool) => tool.name).sort();
    const all = await describeModelSafeCrmTools(fixture.db, member, ministry);
    expect(names(all)).toEqual(["crm_get_organization", "crm_get_person", "crm_list_my_tasks", "crm_search_organizations", "crm_search_people"]);
    expect(names(await describeModelSafeCrmTools(fixture.db, viewer, ministry))).toEqual(["crm_get_organization", "crm_list_my_tasks", "crm_search_organizations"]);
    expect(JSON.stringify(all)).not.toMatch(/email|phone|handle|domain|crm_create_task|crm_get_timeline/i);
    for (const tool of all) expect(tool).toMatchObject({ mode: "read", requiresApproval: false });
  });

  it("isolates ministries and excludes an erased person", async () => {
    await expect(read(outsider, "crm_get_person", { personId: person })).rejects.toMatchObject({ status: 403 });
    await expect(read(outsider, "crm_get_person", { personId: person }, foreign)).rejects.toMatchObject({ status: 404 });
    await expect(read(outsider, "crm_get_organization", { organizationId: organization }, foreign)).rejects.toMatchObject({ status: 404 });
    expect(await read(outsider, "crm_list_my_tasks", {}, foreign)).toEqual({ total: 0, page: 1, tasks: [] });
    const erased = await createContact(fixture.db, owner, ministry, { name: "Synthetic Removed" });
    await eraseContact(fixture.db, owner, ministry, erased.id);
    await expect(read(member, "crm_get_person", { personId: erased.id })).rejects.toMatchObject({ status: 404 });
    expect(await read(member, "crm_search_people", { query: "Synthetic Removed" })).toEqual({ total: 0, page: 1, people: [] });
  });

  it("rejects malformed or extra arguments and every tool outside the profile", async () => {
    await expect(read(owner, "crm_get_person", { personId: "bad" })).rejects.toMatchObject({ status: 400 });
    await expect(read(owner, "crm_list_my_tasks", { assignee: member })).rejects.toMatchObject({ status: 400 });
    await expect(read(owner, "crm_search_people", { includeNotes: true })).rejects.toMatchObject({ status: 400 });
    for (const tool of ["made_up", "toString", "crm_get_timeline", "crm_create_task"]) {
      await expect(read(owner, tool, {})).rejects.toMatchObject({ status: 404 });
    }
  });
});
