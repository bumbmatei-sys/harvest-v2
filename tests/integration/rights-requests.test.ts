import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";
import { createContact, eraseContact, getContact, recordConsent } from "../../src/server/contacts";
import { createCompany } from "../../src/server/companies";
import { createRightsRequest, listRightsRequests, updateRightsRequest } from "../../src/server/crm-rights-requests";
import { exportContactForRequest, notIncluded } from "../../src/server/crm-rights-export";
import { getContactRestriction, setContactRestriction } from "../../src/server/crm-restrictions";
import { mayContact } from "../../src/server/consent-gate";
import { mergeContacts } from "../../src/server/crm-merge";
import { createNote, createTask } from "../../src/server/crm-tasks";
import { createDeal } from "../../src/server/crm-deals";
import { createFieldDefinition, patchRecordFields } from "../../src/server/crm-fields";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { withTenant } from "../../src/server/tenancy";
import { commitImport, createImport, previewImport, rollbackImport, updateImport } from "../../src/server/crm-imports";
import { listContacts } from "../../src/server/contacts";
import { users } from "../../src/db/schema";
import type { ConsentChannel, ConsentPurpose } from "../../src/lib/consent-purposes";

// Account deletion releases Office accounts, whose module is for the server only.
vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const denied = (operation: Promise<unknown>) => expect(operation).rejects.toMatchObject({ status: 403 });
const gate = (user: string, contact: string, purpose: ConsentPurpose, channel: ConsentChannel) =>
  withTenant(f.db, user, p.tenant, "contacts:read", (tx, tenant) => mayContact(tx, tenant, contact, purpose, channel));
const person = (name: string, email: string) => createContact(f.db, p.owner, p.tenant, { name, email });
const grant = (contact: string, purpose: "marketing" | "newsletter" | "messaging", channel: "email" | "sms" = "email") => recordConsent(f.db, p.owner, p.tenant, contact, {
  status: "granted", purpose, channel, noticeVersion: "notice-v1", source: "Synthetic signup", evidence: "Synthetic evidence",
});
const auditFor = async (target: string) => (await f.admin.query("select action, actor_id, metadata from audit_logs where target_id=$1 order by created_at, id", [target])).rows;
const appAs = (user: string, statement: ReturnType<typeof sql>) => withTenant(f.db, user, p.tenant, "workspace:read", (tx) => tx.execute(statement));

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "rights", "example.invalid");
});
afterAll(async () => { await f?.close(); });

describe("rights register (policy pack §7 steps 1-7)", () => {
  it("records every request type, links a person by id only, and audits codes", async () => {
    const someone = await person("Linked person", "linked@example.invalid");
    for (const kind of ["access", "erasure", "correction", "restriction", "objection", "portability"] as const) {
      expect(await createRightsRequest(f.db, p.owner, p.tenant, { kind })).toMatchObject({ kind, contactId: null, extensionReason: null, refusalReason: null });
    }
    await expect(createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", contactId: someone.id, text: "no free text" })).rejects.toThrow();
    const foreign = await createContact(f.db, p.outsider, p.other, { name: "Other ministry person" });
    await expect(createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", contactId: foreign.id })).rejects.toMatchObject({ status: 404 });
    for (const actor of [p.member, p.viewer, p.outsider]) await denied(createRightsRequest(f.db, actor, p.tenant, { kind: "objection" }));
    const linked = await createRightsRequest(f.db, p.admin, p.tenant, { kind: "objection", contactId: someone.id });
    expect(linked.contactId).toBe(someone.id);
    // The database sets the deadline: one calendar month (UTC) after receipt.
    const { rows: [row] } = await f.admin.query(`select deadline = ((received_at at time zone 'UTC') + interval '1 month') at time zone 'UTC' as exact
      from crm_rights_requests where id=$1`, [linked.id]);
    expect(row.exact).toBe(true);
    const [created] = await auditFor(linked.id);
    expect(created).toMatchObject({ action: "privacy.rights_create", actor_id: p.admin,
      metadata: { type: "objection", contact: "linked", extension: "none", refusal: "none", verification: "pending", outcome: "open", version: "1" } });
    expect(JSON.stringify(created.metadata)).not.toContain(someone.id);
    expect((await listRightsRequests(f.db, p.owner, p.tenant, null)).requests.some((r) => r.id === linked.id)).toBe(true);
  });

  it("requires a refusal reason exactly when refusing (Art. 12(4))", async () => {
    const request = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "erasure" });
    const base = { id: request.id, version: 1, verification: "failed" as const };
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { ...base, outcome: "refused" })).rejects.toMatchObject({ status: 400 });
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { ...base, outcome: "withdrawn", refusalReason: "excessive" })).rejects.toMatchObject({ status: 400 });
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { ...base, outcome: "refused", refusalReason: "because" })).rejects.toThrow();
    const refused = await updateRightsRequest(f.db, p.owner, p.tenant, { ...base, outcome: "refused", refusalReason: "identity_not_verified" });
    expect(refused).toMatchObject({ outcome: "refused", refusalReason: "identity_not_verified", version: 2 });
    expect((await auditFor(request.id)).at(-1)?.metadata).toMatchObject({ outcome: "refused", refusal: "identity_not_verified" });
    // The database refuses a refusal without a code and a code without a refusal, whatever the caller.
    const other = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "erasure" });
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`update crm_rights_requests
      set outcome='refused', closed_at=now(), handler_id=${p.owner} where id=${other.id}::uuid`))).rejects.toMatchObject({ cause: { code: "23514" } });
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`update crm_rights_requests
      set refusal_reason='excessive', handler_id=${p.owner} where id=${other.id}::uuid`))).rejects.toMatchObject({ cause: { code: "23514" } });
    // Reopening clears the code.
    expect(await updateRightsRequest(f.db, p.owner, p.tenant, { id: request.id, version: 2, verification: "failed", outcome: null }))
      .toMatchObject({ outcome: null, refusalReason: null, closedAt: null });
  });

  it("moves the deadline only through one timely extension of at most three months (Art. 12(3))", async () => {
    const request = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "access" });
    const months = async (n: number) => (await f.admin.query(`select ((received_at at time zone 'UTC') + make_interval(months => $2)) at time zone 'UTC' as d
      from crm_rights_requests where id=$1`, [request.id, n])).rows[0].d as Date;
    const two = await months(2), three = await months(3);
    const later = new Date(three.getTime() + 1000);
    const update = (version: number, extension?: { reason: string; deadline: string }) =>
      updateRightsRequest(f.db, p.owner, p.tenant, { id: request.id, version, verification: "pending", outcome: null, ...(extension ? { extension } : {}) });
    // The old free deadline field is gone.
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { id: request.id, version: 1, verification: "pending", outcome: null, deadline: two.toISOString() })).rejects.toThrow();
    await expect(update(1, { reason: "complexity", deadline: later.toISOString() })).rejects.toMatchObject({ status: 409 });
    await expect(update(1, { reason: "workload", deadline: two.toISOString() })).rejects.toThrow();
    await expect(update(1, { reason: "complexity", deadline: request.deadline.toISOString() })).rejects.toMatchObject({ status: 409 });
    const extended = await update(1, { reason: "number_of_requests", deadline: two.toISOString() });
    expect(extended).toMatchObject({ extensionReason: "number_of_requests", version: 2 });
    expect(extended.deadline.getTime()).toBe(two.getTime());
    expect(extended.extendedAt).toBeInstanceOf(Date);
    expect((await auditFor(request.id)).at(-1)?.metadata).toMatchObject({ extension: "number_of_requests" });
    // One extension only.
    await expect(update(2, { reason: "complexity", deadline: three.toISOString() })).rejects.toMatchObject({ status: 409 });
    // An ordinary update keeps the extended deadline exactly.
    const kept = await update(2);
    expect(kept.deadline.getTime()).toBe(two.getTime());
    // The database refuses any other move, even from an owner's own session.
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`update crm_rights_requests
      set deadline = deadline + interval '1 day', handler_id=${p.owner} where id=${request.id}::uuid`))).rejects.toMatchObject({ cause: { code: "23514" } });
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`update crm_rights_requests
      set received_at = received_at + interval '1 day', handler_id=${p.owner} where id=${request.id}::uuid`))).rejects.toMatchObject({ cause: { code: "23514" } });
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`insert into crm_rights_requests
      (tenant_id, handler_id, kind, verification, deadline, received_at) values (${p.tenant}::uuid, ${p.owner}, 'access', 'pending', now(), now() + interval '1 day')`)))
      .rejects.toMatchObject({ cause: { code: "23514" } });
  });

  it("takes a past receipt date on create, so the deadline and the extension window run from the real receipt", async () => {
    const received = new Date(Date.now() - 20 * 86_400_000);
    const late = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", receivedAt: received.toISOString() });
    expect(late.receivedAt.getTime()).toBe(received.getTime());
    const { rows: [row] } = await f.admin.query(`select deadline = ((received_at at time zone 'UTC') + interval '1 month') at time zone 'UTC' as exact,
      ((received_at at time zone 'UTC') + interval '3 months') at time zone 'UTC' as cap from crm_rights_requests where id=$1`, [late.id]);
    expect(row.exact).toBe(true);
    // Within the first month of the real receipt: one extension up to receipt + 3 months.
    expect(await updateRightsRequest(f.db, p.owner, p.tenant, { id: late.id, version: 1, verification: "pending", outcome: null,
      extension: { reason: "complexity", deadline: row.cap.toISOString() } })).toMatchObject({ extensionReason: "complexity" });
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { id: late.id, version: 2, verification: "pending", outcome: null,
      extension: { reason: "complexity", deadline: new Date(row.cap.getTime() + 86_400_000).toISOString() } })).rejects.toMatchObject({ status: 409 });
    // Past the first month of the real receipt, no extension, even though the request was logged today.
    const older = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", receivedAt: new Date(Date.now() - 40 * 86_400_000).toISOString() });
    expect(older.deadline.getTime()).toBeLessThan(Date.now());
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { id: older.id, version: 1, verification: "pending", outcome: null,
      extension: { reason: "complexity", deadline: new Date(older.receivedAt.getTime() + 60 * 86_400_000).toISOString() } })).rejects.toMatchObject({ status: 409 });
    // App clock ahead of the database: the server check passes, the database refuses, and the caller still gets the same 400.
    const now = Date.now(), ahead = vi.spyOn(Date, "now").mockReturnValue(now + 120_000);
    try {
      await expect(createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", receivedAt: new Date(now + 60_000).toISOString() })).rejects.toMatchObject({ status: 400, details: { reason: "received_at" } });
    } finally { ahead.mockRestore(); }
    for (const bad of [new Date(Date.now() + 3_600_000), new Date(Date.now() - 400 * 86_400_000)]) {
      await expect(createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", receivedAt: bad.toISOString() })).rejects.toMatchObject({ status: 400, details: { reason: "received_at" } });
    }
  });

  it("refuses an extension recorded after the original one-month deadline", async () => {
    const { rows: [late] } = await f.admin.query(`insert into crm_rights_requests (tenant_id, handler_id, kind, verification, deadline, received_at)
      values ($1, $2, 'access', 'pending', now(), now() - interval '40 days') returning id, deadline, received_at`, [p.tenant, p.owner]);
    expect(late.deadline.getTime()).toBeLessThan(Date.now());
    const deadline = new Date(late.received_at.getTime() + 60 * 86400_000).toISOString();
    await expect(updateRightsRequest(f.db, p.owner, p.tenant, { id: late.id, version: 1, verification: "pending", outcome: null, extension: { reason: "complexity", deadline } }))
      .rejects.toMatchObject({ status: 409 });
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`update crm_rights_requests
      set deadline = ${deadline}::timestamptz, extension_reason = 'complexity', handler_id=${p.owner} where id=${late.id}::uuid`))).rejects.toMatchObject({ cause: { code: "23514" } });
  });
});

describe("restriction (Art. 18)", () => {
  it("is owner/admin only, audited, idempotent, and closes mayContact for every purpose and channel", async () => {
    const someone = await person("Restricted person", "restricted@example.invalid");
    await grant(someone.id, "marketing");
    await grant(someone.id, "messaging", "sms");
    expect(await gate(p.owner, someone.id, "marketing", "email")).toMatchObject({ allowed: true });
    for (const actor of [p.member, p.viewer, p.outsider]) await denied(setContactRestriction(f.db, actor, p.tenant, someone.id, { restricted: true }));
    // Members cannot write the table directly either.
    await expect(appAs(p.member, sql`insert into crm_contact_restrictions (tenant_id, contact_id) values (${p.tenant}::uuid, ${someone.id}::uuid)`))
      .rejects.toMatchObject({ cause: { code: "42501" } });
    expect(await setContactRestriction(f.db, p.admin, p.tenant, someone.id, { restricted: true })).toMatchObject({ restricted: true });
    expect(await setContactRestriction(f.db, p.owner, p.tenant, someone.id, { restricted: true })).toMatchObject({ restricted: true });
    expect((await getContactRestriction(f.db, p.owner, p.tenant, someone.id)).restrictedAt).toBeInstanceOf(Date);
    for (const [purpose, channel] of [["marketing", "email"], ["messaging", "sms"], ["newsletter", "email"], ["outreach_follow_up", "social"]] as const) {
      expect(await gate(p.owner, someone.id, purpose, channel)).toEqual({ allowed: false, reason: "contact_restricted", event: null });
      // A member sending under their own session sees the restriction too (fail closed).
      expect(await gate(p.member, someone.id, purpose, channel)).toMatchObject({ allowed: false, reason: "contact_restricted" });
    }
    await expect(appAs(p.member, sql`delete from crm_contact_restrictions where contact_id = ${someone.id}::uuid returning contact_id`))
      .resolves.toMatchObject({ rows: [] });
    expect(await setContactRestriction(f.db, p.owner, p.tenant, someone.id, { restricted: false })).toEqual({ restricted: false, restrictedAt: null });
    expect(await setContactRestriction(f.db, p.owner, p.tenant, someone.id, { restricted: false })).toEqual({ restricted: false, restrictedAt: null });
    expect(await gate(p.owner, someone.id, "marketing", "email")).toMatchObject({ allowed: true });
    expect((await auditFor(someone.id)).filter((row) => row.action.startsWith("contact.") && row.action.includes("restrict")))
      .toEqual([{ action: "contact.restrict", actor_id: p.admin, metadata: {} }, { action: "contact.unrestrict", actor_id: p.owner, metadata: {} }]);
    await expect(setContactRestriction(f.db, p.owner, p.tenant, someone.id, { restricted: "yes" })).rejects.toThrow();
    const foreign = await createContact(f.db, p.outsider, p.other, { name: "Foreign" });
    await expect(setContactRestriction(f.db, p.owner, p.tenant, foreign.id, { restricted: true })).rejects.toMatchObject({ status: 404 });
  });

  it("carries the restriction and the request link to the surviving person on merge", async () => {
    const source = await person("Merge source", "source@example.invalid");
    const target = await person("Merge target", "target@example.invalid");
    await grant(target.id, "marketing");
    await setContactRestriction(f.db, p.owner, p.tenant, source.id, { restricted: true });
    const request = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "restriction", contactId: source.id });
    const before = (await auditFor(request.id)).length;
    const [s, t] = [await getContact(f.db, p.owner, p.tenant, source.id), await getContact(f.db, p.owner, p.tenant, target.id)];
    await mergeContacts(f.db, p.owner, p.tenant, target.id, { sourceId: source.id, sourceVersion: s.version, targetVersion: t.version });
    expect(await gate(p.owner, target.id, "marketing", "email")).toMatchObject({ allowed: false, reason: "contact_restricted" });
    const { rows: [row] } = await f.admin.query("select contact_id from crm_rights_requests where id=$1", [request.id]);
    expect(row.contact_id).toBe(target.id);
    // A system re-link is not a handler action: no fresh audit row.
    expect((await auditFor(request.id)).length).toBe(before);
    const { rows: [flags] } = await f.admin.query("select pg_get_functiondef('public.account_self_reset()'::regprocedure) a, pg_get_functiondef('public.blog_scope_clear()'::regprocedure) b");
    expect(flags.a).toContain("'app.crm_rights_merge'");
    expect(flags.b).toContain("'app.crm_rights_merge'");
  });

  it("keeps an imported person who is restricted or named by a rights request when a member rolls the import back", async () => {
    const created = await createImport(f.db, p.member, p.tenant, { entity: "person", clientKey: crypto.randomUUID(), fileName: "people.csv",
      csv: "Name,Email\nImported restricted,imported-restricted@example.invalid\nImported requester,imported-requester@example.invalid\nImported plain,imported-plain@example.invalid" });
    await previewImport(f.db, p.member, p.tenant, created.id, { version: created.version });
    let result = await commitImport(f.db, p.member, p.tenant, created.id);
    while (result.remaining > 0) result = await commitImport(f.db, p.member, p.tenant, created.id);
    const find = async (q: string) => (await listContacts(f.db, p.owner, p.tenant, { q })).rows[0];
    const [restricted, requester] = [await find("imported-restricted@example.invalid"), await find("imported-requester@example.invalid")];
    await setContactRestriction(f.db, p.owner, p.tenant, restricted.id, { restricted: true });
    const request = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", contactId: requester.id });
    const rolled = await rollbackImport(f.db, p.member, p.tenant, created.id);
    expect(rolled.result).toEqual({ removed: 1, reverted: 0, kept: 2 });
    expect(await find("imported-plain@example.invalid")).toBeUndefined();
    expect((await find("imported-restricted@example.invalid"))?.id).toBe(restricted.id);
    expect((await getContactRestriction(f.db, p.owner, p.tenant, restricted.id)).restricted).toBe(true);
    expect((await f.admin.query("select contact_id from crm_rights_requests where id=$1", [request.id])).rows[0].contact_id).toBe(requester.id);
  });

  it("leaves the fields an import filled on a restricted or request-linked person when a member rolls the import back", async () => {
    const pat = await createContact(f.db, p.owner, p.tenant, { name: "Pat Filled", phone: "+4915100000101" });
    const sam = await createContact(f.db, p.owner, p.tenant, { name: "Sam Filled", phone: "+4915100000102" });
    const lee = await createContact(f.db, p.owner, p.tenant, { name: "Lee Filled", phone: "+4915100000103" });
    let created = await createImport(f.db, p.member, p.tenant, { entity: "person", clientKey: crypto.randomUUID(), fileName: "fill.csv",
      csv: "Name,Phone,Email,Notes\nPat Filled,+4915100000101,pat-filled@example.invalid,Imported note\nSam Filled,+4915100000102,sam-filled@example.invalid,Imported note\nLee Filled,+4915100000103,lee-filled@example.invalid,Imported note" });
    created = await updateImport(f.db, p.member, p.tenant, created.id, { onMatch: "fill", version: created.version });
    await previewImport(f.db, p.member, p.tenant, created.id, { version: created.version });
    let result = await commitImport(f.db, p.member, p.tenant, created.id);
    while (result.remaining > 0) result = await commitImport(f.db, p.member, p.tenant, created.id);
    for (const someone of [pat, sam, lee]) expect((await getContact(f.db, p.owner, p.tenant, someone.id)).notes).toBe("Imported note");
    await setContactRestriction(f.db, p.owner, p.tenant, pat.id, { restricted: true });
    await createRightsRequest(f.db, p.owner, p.tenant, { kind: "correction", contactId: sam.id });
    const rolled = await rollbackImport(f.db, p.member, p.tenant, created.id);
    // The aggregate kept count includes people kept for a rights hold.
    expect(rolled.result).toEqual({ removed: 0, reverted: 1, kept: 2 });
    for (const [someone, email] of [[pat, "pat-filled@example.invalid"], [sam, "sam-filled@example.invalid"]] as const) {
      const after = await getContact(f.db, p.owner, p.tenant, someone.id);
      expect(after.notes).toBe("Imported note");
      expect(after.identifiers.map((item) => item.value)).toContain(email);
    }
    const reverted = await getContact(f.db, p.owner, p.tenant, lee.id);
    expect(reverted.notes).toBe("");
    expect(reverted.identifiers.map((item) => item.kind)).toEqual(["phone"]);
  });

  it("stamps the restriction date with the database clock", async () => {
    const someone = await person("Stamped person", "stamped@example.invalid");
    await expect(appAs(p.owner, sql`insert into crm_contact_restrictions (tenant_id, contact_id, restricted_at)
      values (${p.tenant}::uuid, ${someone.id}::uuid, '2020-01-01T00:00:00Z') returning restricted_at`)).resolves.toMatchObject({ rowCount: 1 });
    const { rows: [row] } = await f.admin.query("select restricted_at > now() - interval '1 minute' as fresh from crm_contact_restrictions where contact_id=$1", [someone.id]);
    expect(row.fresh).toBe(true);
    // The app role cannot claim the merge exemption by setting the merge flag itself.
    const other = await person("Stamped flag person", "stamped-flag@example.invalid");
    await withTenant(f.db, p.owner, p.tenant, "connect:privacy", async (tx) => {
      await tx.execute(sql`select set_config('app.crm_rights_merge', ${p.tenant}, true)`);
      await tx.execute(sql`insert into crm_contact_restrictions (tenant_id, contact_id, restricted_at) values (${p.tenant}::uuid, ${other.id}::uuid, '2020-01-01T00:00:00Z')`);
    });
    expect((await f.admin.query("select restricted_at > now() - interval '1 minute' as fresh from crm_contact_restrictions where contact_id=$1", [other.id])).rows[0].fresh).toBe(true);
  });

  it("follows contact erasure to the tombstone and clears the restriction audit target", async () => {
    const someone = await person("Erased person", "erased@example.invalid");
    await setContactRestriction(f.db, p.owner, p.tenant, someone.id, { restricted: true });
    const request = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "erasure", contactId: someone.id });
    const before = (await auditFor(request.id)).length;
    await eraseContact(f.db, p.owner, p.tenant, someone.id);
    const { rows: [row] } = await f.admin.query("select r.contact_id, c.erased_at from crm_rights_requests r join contacts c on c.tenant_id=r.tenant_id and c.id=r.contact_id where r.id=$1", [request.id]);
    expect(row.contact_id).not.toBe(someone.id);
    expect(row.erased_at).not.toBeNull();
    expect((await f.admin.query("select 1 from crm_contact_restrictions where contact_id=$1", [row.contact_id])).rowCount).toBe(1);
    expect((await auditFor(request.id)).length).toBe(before);
    expect((await f.admin.query("select 1 from audit_logs where target_id=$1 or metadata::text like $2", [someone.id, `%${someone.id}%`])).rowCount).toBe(0);
    // The erased person can no longer be linked or restricted.
    await expect(setContactRestriction(f.db, p.owner, p.tenant, row.contact_id, { restricted: false })).rejects.toMatchObject({ status: 404 });
    await expect(createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", contactId: row.contact_id })).rejects.toMatchObject({ status: 404 });
  });
});

describe("staff-assisted access export for one person", () => {
  it("exports only through a verified, open access or portability request and audits counts only", async () => {
    const subject = await createContact(f.db, p.owner, p.tenant, { name: "Export subject", email: "subject@example.invalid", kinds: ["donor", "member"] });
    const bystander = await person("Bystander", "bystander@example.invalid");
    await grant(subject.id, "marketing");
    await grant(bystander.id, "marketing");
    await createNote(f.db, p.owner, p.tenant, { target: "person", targetId: subject.id, body: "Synthetic note about the subject" });
    await createNote(f.db, p.owner, p.tenant, { target: "person", targetId: bystander.id, body: "Bystander note" });
    await createTask(f.db, p.owner, p.tenant, { title: "Call back", contactId: subject.id, assigneeUserId: p.member });
    await createDeal(f.db, p.owner, p.tenant, { name: "Synthetic pledge", contactId: subject.id, ownerUserId: p.admin });
    const company = await createCompany(f.db, p.owner, p.tenant, { name: "Synthetic Fellowship" });
    const linked = await createContact(f.db, p.owner, p.tenant, { name: "Linked subject", email: "linked-subject@example.invalid", companyId: company.id, title: "Elder" });
    const spouse = await createFieldDefinition(f.db, p.owner, p.tenant, { objectType: "person", label: "Spouse", type: "relation", relationTarget: "person" });
    const group = await createFieldDefinition(f.db, p.owner, p.tenant, { objectType: "person", label: "Group", type: "select", options: [{ value: "youth", label: "Youth" }] });
    await patchRecordFields(f.db, p.owner, p.tenant, "person", subject.id, { version: (await getContact(f.db, p.owner, p.tenant, subject.id)).version, values: { [spouse.key]: bystander.id, [group.key]: "youth" } });

    const request = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "access", contactId: subject.id });
    await expect(exportContactForRequest(f.db, p.owner, p.tenant, request.id)).rejects.toMatchObject({ status: 409, details: { reason: "verification" } });
    const verified = await updateRightsRequest(f.db, p.owner, p.tenant, { id: request.id, version: 1, verification: "verified", outcome: null });
    for (const actor of [p.member, p.viewer, p.outsider]) await denied(exportContactForRequest(f.db, actor, p.tenant, request.id));
    const erasureRequest = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "erasure", contactId: subject.id });
    await updateRightsRequest(f.db, p.owner, p.tenant, { id: erasureRequest.id, version: 1, verification: "verified", outcome: null });
    await expect(exportContactForRequest(f.db, p.owner, p.tenant, erasureRequest.id)).rejects.toMatchObject({ status: 409, details: { reason: "kind" } });
    const unlinked = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "portability" });
    await updateRightsRequest(f.db, p.owner, p.tenant, { id: unlinked.id, version: 1, verification: "verified", outcome: null });
    await expect(exportContactForRequest(f.db, p.owner, p.tenant, unlinked.id)).rejects.toMatchObject({ status: 409, details: { reason: "no_contact" } });
    await expect(exportContactForRequest(f.db, p.outsider, p.other, request.id)).rejects.toMatchObject({ status: 404 });

    const before = (await auditFor(request.id)).length;
    const decrypts = async () => (await f.admin.query("select actor_id, target_id, metadata from audit_logs where tenant_id=$1 and action='privacy.contact_decrypt' and metadata->>'purpose'='subject-access' order by created_at, id", [p.tenant])).rows;
    const decryptsBefore = (await decrypts()).length;
    const data = await exportContactForRequest(f.db, p.admin, p.tenant, request.id);
    // Sealed contact details are opened only through the audited opener: one counts-only row, no target, no value (HC-DEC5).
    const opened = await decrypts();
    expect(opened.length).toBe(decryptsBefore + 1);
    expect(opened.at(-1)).toEqual({ actor_id: p.admin, target_id: null, metadata: { purpose: "subject-access", count: "1" } });
    expect((await f.admin.query("select count(*)::int as n from contact_identifiers where tenant_id=$1 and contact_id=$2 and value_envelope::text like '%subject@example.invalid%'", [p.tenant, subject.id])).rows[0].n).toBe(0);
    expect(data).toMatchObject({ format: "harvest-contact-data", version: 1, request: { id: request.id, type: "access" },
      person: { name: "Export subject", kinds: ["member", "donor"], restrictedAt: null }, identifiers: [{ kind: "email", value: "subject@example.invalid" }],
      consents: [{ purpose: "marketing", channel: "email", status: "granted", source: "Synthetic signup", evidence: "Synthetic evidence" }],
      crmNotes: [{ body: "Synthetic note about the subject" }], tasks: [{ title: "Call back" }], deals: [{ name: "Synthetic pledge" }],
      sources: { first: { kind: "manual" } }, followUpCases: [], newsletterSubscriptions: [],
      notes: { truncated: [], notIncluded: [...notIncluded] } });
    expect(data.customFields).toEqual(expect.arrayContaining([
      { field: "Spouse", type: "relation", value: null, omitted: "third_party" }, { field: "Group", type: "select", value: ["Youth"] }]));
    const text = JSON.stringify(data);
    for (const leak of [p.owner, p.admin, p.member, "Bystander", bystander.id, "bystander@example.invalid", subject.id]) expect(text).not.toContain(leak);
    // Company links belong to the person they were made for.
    const companyRequest = await createRightsRequest(f.db, p.owner, p.tenant, { kind: "portability", contactId: linked.id });
    await updateRightsRequest(f.db, p.owner, p.tenant, { id: companyRequest.id, version: 1, verification: "verified", outcome: null });
    expect((await exportContactForRequest(f.db, p.owner, p.tenant, companyRequest.id)).companies).toEqual([expect.objectContaining({ company: "Synthetic Fellowship", title: "Elder", isPrimary: true })]);

    const rows = await auditFor(request.id);
    expect(rows.length).toBe(before + 1);
    expect(rows.at(-1)).toMatchObject({ action: "privacy.rights_export", actor_id: p.admin,
      metadata: { type: "access", consents: "1", crmNotes: "1", tasks: "1", deals: "1", identifiers: "1", truncated: "0" } });
    expect(JSON.stringify(rows.at(-1)!.metadata)).not.toContain(subject.id);

    // A closed request cannot be used again, and an erased person cannot be exported.
    await updateRightsRequest(f.db, p.owner, p.tenant, { id: request.id, version: verified.version, verification: "verified", outcome: "fulfilled" });
    await expect(exportContactForRequest(f.db, p.owner, p.tenant, request.id)).rejects.toMatchObject({ status: 409, details: { reason: "closed" } });
    await eraseContact(f.db, p.owner, p.tenant, linked.id);
    await expect(exportContactForRequest(f.db, p.owner, p.tenant, companyRequest.id)).rejects.toMatchObject({ status: 409, details: { reason: "contact_unavailable" } });
  });
});

describe("account deletion and the contact-decrypt audit (Codex v22 finding 1)", () => {
  it("replaces a deleted user's id on invitation-claim audit rows with a fixed marker", async () => {
    const guest = "rights-guest", stays = "rights-stays";
    await f.db.insert(users).values([{ id: guest, name: guest, email: "guest@example.invalid", emailVerified: true },
      { id: stays, name: stays, email: "stays@example.invalid", emailVerified: true }]);
    const record = "00000000-0000-4000-8000-00000000c1a1";
    for (const actor of [guest, stays]) {
      await f.admin.query("insert into connect_contact_decrypt_audit (tenant_id, record_id, purpose, actor_kind, actor_id) values ($1,$2,'invitation_claim','user',$3)", [p.tenant, record, actor]);
    }
    await f.admin.query("insert into connect_contact_decrypt_audit (tenant_id, record_id, purpose, actor_kind, actor_id) values ($1,$2,'invitation_dispatch','worker','invitation-dispatch')", [p.tenant, record]);
    // A ministry owner reads the audit; before deletion it names the guest.
    const read = async () => (await withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute<{ actor_id: string; purpose: string }>(
      sql`select actor_id, purpose from connect_contact_decrypt_audit where record_id = ${record}::uuid order by actor_id`))).rows;
    expect((await read()).map((row) => row.actor_id)).toContain(guest);
    expect(await deleteMyAccount(f.db, guest, new Date(), { confirm: "DELETE" }, null)).toMatchObject({ reference: expect.any(String) });
    const after = await read();
    expect(after.map((row) => row.actor_id).sort()).toEqual(["former-member", "invitation-dispatch", stays].sort());
    expect(JSON.stringify(after)).not.toContain(guest);
    // The app cannot rewrite audit rows itself.
    await expect(withTenant(f.db, p.owner, p.tenant, "connect:privacy", (tx) => tx.execute(sql`update connect_contact_decrypt_audit set actor_id = 'x' where record_id = ${record}::uuid`)))
      .rejects.toMatchObject({ cause: { code: "42501" } });
  });
});
