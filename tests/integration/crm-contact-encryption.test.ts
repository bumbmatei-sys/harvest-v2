import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";
import { createContact, eraseContact, getContact, listContacts, patchContact } from "../../src/server/contacts";
import { mergeContacts } from "../../src/server/crm-merge";
import { commitImport, createImport, previewImport, rollbackImport, updateImport } from "../../src/server/crm-imports";
import { identifierHashes, lookupHashes, normalizeIdentifier, sqlLookupKeys, type IdentifierKind } from "../../src/server/crm-contact-crypto";
import { rotateCrmIdentifiers, sealQuarantinedIdentifiers } from "../../src/server/crm-identifier-maintenance";
import { identifierRows, identifierValue } from "./crm-identifier-helpers";

// HC-DEC5 part 2 (the CRM encryption migration): CRM email addresses, phone numbers and handles are stored only as envelopes and keyed
// fingerprints. These tests cover storage, search, uniqueness, erasure, audit, JS/SQL parity, the backfill and rotation.

const decrypts = async (admin: { query: (q: string, v?: unknown[]) => Promise<{ rows: { purpose: string; count: string; actor_id: string | null }[] }> }, tenant: string) =>
  (await admin.query("select metadata->>'purpose' as purpose, metadata->>'count' as count, actor_id from audit_logs where tenant_id = $1 and action = 'privacy.contact_decrypt' order by created_at, id", [tenant])).rows;

describe("sealed CRM identifiers", () => {
  let f: Awaited<ReturnType<typeof testDatabase>>;
  let p: Awaited<ReturnType<typeof seedPeople>>;
  beforeAll(async () => {
    f = await testDatabase({ migrationOwner: true });
    p = await seedPeople(f, "crmseal", "example.invalid");
  });
  afterAll(async () => { await f?.close(); });

  it("stores no readable email, phone or handle, and opens them for staff with a counts-only audit row", async () => {
    const person = await createContact(f.db, p.owner, p.tenant, { name: "Sealed One", email: "Ada.Lovelace@Example.org", phone: "+40 700 000 123", social: "@Ada_L" });
    const { rows } = await f.admin.query("select * from contact_identifiers where tenant_id = $1 and contact_id = $2", [p.tenant, person.id]);
    expect(rows).toHaveLength(3);
    const stored = JSON.stringify(rows).toLowerCase();
    for (const fragment of ["lovelace", "example.org", "700000123", "700 000", "ada_l"]) expect(stored).not.toContain(fragment);
    expect(Object.keys(rows[0]).sort()).toEqual(["contact_id", "id", "kind", "lookup_hash", "search_hash", "tenant_id", "value_envelope"]);
    const before = (await decrypts(f.admin, p.tenant)).length;
    const opened = await getContact(f.db, p.owner, p.tenant, person.id);
    expect(Object.fromEntries(opened.identifiers.map((item: { kind: string; value: string }) => [item.kind, item.value])))
      .toEqual({ email: "ada.lovelace@example.org", phone: "+40700000123", social: "@Ada_L" });
    const after = await decrypts(f.admin, p.tenant);
    expect(after.slice(before)).toEqual([{ purpose: "crm-view", count: "3", actor_id: p.owner }]);
    expect(JSON.stringify(after)).not.toContain("lovelace");
  });

  it("finds a person by full address in any case, by email domain, by phone in any format and by the last four digits", async () => {
    const person = await createContact(f.db, p.owner, p.tenant, { name: "Search Target", email: "grace.hopper@navy.example", phone: "+12025550147" });
    const found = async (q: string) => (await listContacts(f.db, p.owner, p.tenant, { q })).rows.map((item: { id: string }) => item.id);
    for (const q of ["GRACE.HOPPER@navy.example", " grace.hopper@navy.example ", "@navy.example", "navy.example", "+1 (202) 555-0147", "12025550147", "0147"]) {
      expect(await found(q), q).toContain(person.id);
    }
    for (const q of ["hopper", "grace", "navy", "555-01"]) expect(await found(q), q).not.toContain(person.id);
    // Names stay searchable as before.
    expect(await found("Search Target")).toContain(person.id);
  });

  it("keeps one person per address across capitals and phone formats, and updates compare by fingerprint", async () => {
    const first = await createContact(f.db, p.owner, p.tenant, { name: "Unique A", email: "unique@example.invalid", phone: "+12025550111" });
    await expect(createContact(f.db, p.owner, p.tenant, { name: "Unique B", email: "UNIQUE@example.invalid" })).rejects.toMatchObject({ status: 409 });
    await expect(createContact(f.db, p.owner, p.tenant, { name: "Unique C", phone: "+1 202 555 0111" })).rejects.toMatchObject({ status: 409 });
    const ids = (await f.admin.query("select id from contact_identifiers where tenant_id = $1 and contact_id = $2 order by kind", [p.tenant, first.id])).rows;
    const current = await getContact(f.db, p.owner, p.tenant, first.id);
    // The same address in other capitals is no change: the identifier row stays.
    await patchContact(f.db, p.owner, p.tenant, first.id, { version: current.version, email: "Unique@Example.invalid", phone: "+1 202 555 0111" });
    expect((await f.admin.query("select id from contact_identifiers where tenant_id = $1 and contact_id = $2 order by kind", [p.tenant, first.id])).rows).toEqual(ids);
  });

  it("erases the sealed identifiers with the person and records the opened count", async () => {
    const person = await createContact(f.db, p.owner, p.tenant, { name: "Erase Me", email: "erase.me@example.invalid", phone: "+12025550199" });
    await eraseContact(f.db, p.owner, p.tenant, person.id);
    expect(await identifierRows(f.admin, "erase.me@example.invalid", "email", p.tenant)).toEqual([]);
    expect((await decrypts(f.admin, p.tenant)).at(-1)).toEqual({ purpose: "crm-erasure", count: "2", actor_id: p.owner });
  });

  it("normalizes and fingerprints exactly like the database", async () => {
    const cases: [IdentifierKind, string][] = [
      ["email", "  Mixed.Case@Example.ORG  "], ["email", "a@b.co"], ["phone", " +40 (700) 000-000.000 "], ["phone", "+12025550100"],
      ["social", "@Some_Handle"], ["social", "plain.handle"],
    ];
    const client = await f.admin.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.crm_lookup_keys', $1, true)", [await sqlLookupKeys()]);
      for (const [kind, value] of cases) {
        const { rows: [row] } = await client.query<{ normalized: string; lookup: string[] }>(
          "select public.crm_identifier_normalize($1, $2) as normalized, public.crm_identifier_lookup($3::uuid, $1, $2) as lookup", [kind, value, p.tenant]);
        expect(row.normalized, value).toBe(normalizeIdentifier(kind, value));
        expect(row.lookup, value).toEqual(await lookupHashes(p.tenant, kind, value));
      }
      await client.query("rollback");
    } finally { client.release(); }
  });
});

describe("sealing existing rows and rotating keys", () => {
  let f: Awaited<ReturnType<typeof testDatabase>>;
  const owner = "crmseal-upgrade";
  const tenant = randomUUID(), person = randomUUID(), other = randomUUID(), gone = randomUUID(), merged = randomUUID();
  // Fixed row ids, so the person's spelling of the shared address always seals first and the twin's is the conflict.
  const ids = Array.from({ length: 6 }, (_, n) => `00000000-0000-4000-8000-00000000000${n + 1}`);
  beforeAll(async () => {
    f = await testDatabase({ migrationOwner: true, beforeCrmEncryptionMigration: async (admin) => {
      await admin.query("insert into users (id,name,email) values ($1,'Owner','crmseal-upgrade@example.test')", [owner]);
      await admin.query("insert into workspaces (tenant_id,name,created_by) values ($1,'Seal upgrade',$2)", [tenant, owner]);
      await admin.query("insert into workspace_members (tenant_id,user_id,role_id) values ($1,$2,'owner')", [tenant, owner]);
      await admin.query("insert into contacts (tenant_id,id,name) values ($1,$2,'Legacy Person'),($1,$3,'Legacy Twin'),($1,$4,'Legacy Gone'),($1,$5,'Legacy Merged')",
        [tenant, person, other, gone, merged]);
      await admin.query(`insert into contact_identifiers (tenant_id,id,contact_id,kind,value,normalized_value) values
        ($1,$6,$2,'email','Legacy@Example.test','legacy@example.test'), ($1,$7,$2,'phone','+12025550123','+12025550123'),
        ($1,$8,$3,'email','LEGACY@example.test ','legacy@example.test '), ($1,$9,$4,'email','gone@example.test','gone@example.test'),
        ($1,$10,$5,'social','@legacy_merged','legacy_merged'), ($1,$11,$5,'email','merged@example.test','merged@example.test')`,
        [tenant, person, other, gone, merged, ...ids]);
    } });
  });
  afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

  const quarantined = async (contact: string) =>
    (await f.admin.query<{ n: number }>("select count(*)::int as n from contact_identifiers_unsealed where tenant_id = $1 and contact_id = $2", [tenant, contact])).rows[0].n;
  const plainAnywhere = async (fragment: string) => (await f.admin.query<{ n: number }>(`select
    (select count(*) from contact_identifiers_unsealed where value ilike $1) + (select count(*) from crm_import_rows where raw::text ilike $1) as n`, [`%${fragment}%`])).rows[0].n;

  it("quarantines plain rows at migration; erasure, merge and deletion handle quarantined values without keys; the backfill seals the rest", async () => {
    expect((await f.admin.query("select count(*)::int as n from contact_identifiers where tenant_id = $1", [tenant])).rows[0].n).toBe(0);
    // An import previewed but not committed carries the quarantined addresses in rows linked to nobody.
    const draft = await createImport(f.db, owner, tenant, { entity: "person", clientKey: randomUUID(), fileName: "legacy.csv",
      csv: "Name,Email\nSomeone,gone@example.test\nSomeone Else,merged@example.test" });
    await previewImport(f.db, owner, tenant, draft.id, { version: draft.version });
    expect(Number(await plainAnywhere("gone@"))).toBe(2);
    expect(await sealQuarantinedIdentifiers(f.admin, "check")).toMatchObject({ remaining: 6, discarded: 0 });
    // With no CRM key at all (as in production), erasure and merge of people with nothing sealed still work.
    vi.stubEnv("CRM_CONTACT_KEK_V1", ""); vi.stubEnv("CRM_LOOKUP_KEY_V1", "");
    try {
      // Erasure scrubs import rows with the quarantined value and deletes it.
      await eraseContact(f.db, owner, tenant, gone);
      expect(await quarantined(gone)).toBe(0);
      expect(Number(await plainAnywhere("gone@"))).toBe(0);
      // Merge scrubs with the source's quarantined values, drops a kind the survivor already has, and moves the rest.
      const [target, source] = [await getContact(f.db, owner, tenant, person), await getContact(f.db, owner, tenant, merged)];
      await mergeContacts(f.db, owner, tenant, person, { sourceId: merged, targetVersion: target.version, sourceVersion: source.version });
    } finally { vi.unstubAllEnvs(); }
    expect(await quarantined(merged)).toBe(0);
    expect(await quarantined(person)).toBe(3);
    expect(Number(await plainAnywhere("merged@"))).toBe(0);
    // A quarantined value whose person no longer exists is reported by "check" and dropped by the backfill instead of stopping it.
    await f.admin.query("insert into contact_identifiers_unsealed (tenant_id,id,contact_id,kind,value) values ($1,$2,$3,'email','orphan@example.test')", [tenant, randomUUID(), randomUUID()]);
    expect(await sealQuarantinedIdentifiers(f.admin, "check")).toMatchObject({ remaining: 5, discarded: 1 });
    const sealed = await sealQuarantinedIdentifiers(f.admin, "run");
    expect(sealed).toEqual({ sealed: 3, conflicts: 1, invalid: 0, discarded: 1, remaining: 1 });
    expect(await identifierValue(f.admin, tenant, person)).toBe("Legacy@Example.test");
    expect(await identifierValue(f.admin, tenant, person, "phone")).toBe("+12025550123");
    expect(await identifierValue(f.admin, tenant, person, "social")).toBe("@legacy_merged");
    expect(JSON.stringify((await f.admin.query("select * from contact_identifiers where tenant_id = $1", [tenant])).rows).toLowerCase()).not.toContain("legacy");
    expect((await f.admin.query("select metadata from audit_logs where tenant_id = $1 and action = 'privacy.contact_decrypt' and metadata->>'purpose' = 'seal-backfill'", [tenant])).rows)
      .toEqual([{ metadata: { purpose: "seal-backfill", count: "4" } }]);
  });

  it("removes a quarantined value an import filled when that import is rolled back", async () => {
    // Simulates an import committed before the migration: its filled email now waits in quarantine instead of being sealed.
    const filled = await createContact(f.db, owner, tenant, { name: "Fill Target", phone: "+12025550177" });
    const run = await createImport(f.db, owner, tenant, { entity: "person", clientKey: randomUUID(), fileName: "fill.csv",
      csv: "Name,Email,Phone\nFill Target,fill@example.test,+12025550177" });
    const updated = await updateImport(f.db, owner, tenant, run.id, { onMatch: "fill", version: run.version });
    await previewImport(f.db, owner, tenant, run.id, { version: updated.version });
    await commitImport(f.db, owner, tenant, run.id);
    const [row] = await identifierRows(f.admin, "fill@example.test", "email", tenant);
    await f.admin.query("delete from contact_identifiers where tenant_id = $1 and id = $2", [tenant, row.id]);
    await f.admin.query("insert into contact_identifiers_unsealed (tenant_id,id,contact_id,kind,value) values ($1,$2,$3,'email','fill@example.test')", [tenant, row.id, filled.id]);
    expect((await rollbackImport(f.db, owner, tenant, run.id)).result).toMatchObject({ reverted: 1 });
    expect(await quarantined(filled.id)).toBe(0);
  });

  it("keeps a person's own quarantined value when a later fill import is rolled back, and when they survive a merge", async () => {
    // A person whose original email waits in quarantine gets a sealed email from a later fill import.
    const kept = await createContact(f.db, owner, tenant, { name: "Kept Original", phone: "+12025550188" });
    await f.admin.query("insert into contact_identifiers_unsealed (tenant_id,id,contact_id,kind,value,moved_at) values ($1,$2,$3,'email','original@example.test',now() - interval '1 day')",
      [tenant, randomUUID(), kept.id]);
    const run = await createImport(f.db, owner, tenant, { entity: "person", clientKey: randomUUID(), fileName: "later.csv",
      csv: "Name,Email,Phone\nKept Original,later@example.test,+12025550188" });
    const updated = await updateImport(f.db, owner, tenant, run.id, { onMatch: "fill", version: run.version });
    await previewImport(f.db, owner, tenant, run.id, { version: updated.version });
    await commitImport(f.db, owner, tenant, run.id);
    expect(await identifierRows(f.admin, "later@example.test", "email", tenant)).toHaveLength(1);
    expect((await rollbackImport(f.db, owner, tenant, run.id)).result).toMatchObject({ reverted: 1 });
    expect(await identifierRows(f.admin, "later@example.test", "email", tenant)).toHaveLength(0);
    expect(await quarantined(kept.id)).toBe(1);
    // Merging a person with a sealed email into it keeps the survivor's own (quarantined) email and drops the source's.
    const source = await createContact(f.db, owner, tenant, { name: "Merge Source", email: "source@example.test" });
    const target = await getContact(f.db, owner, tenant, kept.id);
    const result = await mergeContacts(f.db, owner, tenant, kept.id, { sourceId: source.id, targetVersion: target.version, sourceVersion: source.version });
    expect(result.moved).toMatchObject({ identifiers: 0, droppedIdentifiers: 1 });
    expect(await identifierRows(f.admin, "source@example.test", "email", tenant)).toHaveLength(0);
    expect(await quarantined(kept.id)).toBe(1);
  });

  it("rotates every value to the newest keys and refuses to report done while old versions remain", async () => {
    const oldKek = process.env.CRM_CONTACT_KEK_V1!, oldLookup = process.env.CRM_LOOKUP_KEY_V1!;
    const before = await identifierHashes(tenant, "email", "legacy@example.test");
    vi.stubEnv("CRM_CONTACT_KEK_V2", randomBytes(32).toString("hex"));
    vi.stubEnv("CRM_LOOKUP_KEY_V2", randomBytes(32).toString("hex"));
    expect(await rotateCrmIdentifiers(f.admin, "check")).toEqual({ rotated: 0, failed: 0, remaining: 5 });
    // During rotation both versions match.
    expect(await identifierRows(f.admin, "LEGACY@example.test", "email", tenant)).toHaveLength(1);
    expect(await rotateCrmIdentifiers(f.admin, "run")).toEqual({ rotated: 5, failed: 0, remaining: 0 });
    const { rows } = await f.admin.query<{ lookup_hash: string; key: string }>("select lookup_hash, value_envelope->>'keyVersion' as key from contact_identifiers where tenant_id = $1", [tenant]);
    expect(rows.every((row) => row.lookup_hash.startsWith("v2:") && row.key === "v2")).toBe(true);
    expect(rows.map((row) => row.lookup_hash)).not.toContain(before.lookupHash);
    // With the old keys removed, the values still open and match.
    vi.stubEnv("CRM_CONTACT_KEK_V1", "");
    vi.stubEnv("CRM_LOOKUP_KEY_V1", "");
    expect(await identifierValue(f.admin, tenant, person)).toBe("Legacy@Example.test");
    expect(await identifierRows(f.admin, "legacy@example.test", "email", tenant)).toHaveLength(1);
    vi.stubEnv("CRM_CONTACT_KEK_V1", oldKek);
    vi.stubEnv("CRM_LOOKUP_KEY_V1", oldLookup);
  });
});
