import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { identifierBinding, identifierHashes, lookupHashes, openIdentifierEnvelope, sealIdentifier, type IdentifierKind } from "../../src/server/crm-contact-crypto";

// Test helpers for sealed CRM identifiers (the CRM encryption migration): tests match by fingerprint under the test-only keys from
// tests/crm-test-keys.ts, exactly as the app does, and never read a plain value from the table.

type Queryable = Pick<Pool, "query">;
export type IdentifierRow = { tenant_id: string; contact_id: string; id: string; kind: IdentifierKind };

/** The identifier rows, in any ministry, whose fingerprint matches the value (any capitals, any phone separators). */
export async function identifierRows(admin: Queryable, value: string, kind: IdentifierKind = "email", tenant?: string): Promise<IdentifierRow[]> {
  const { rows } = await admin.query<IdentifierRow & { lookup_hash: string }>(
    "select tenant_id, contact_id, id, kind, lookup_hash from contact_identifiers where kind = $1 and ($2::uuid is null or tenant_id = $2::uuid)", [kind, tenant ?? null]);
  const matches: IdentifierRow[] = [];
  for (const row of rows) {
    if ((await lookupHashes(row.tenant_id, kind, value)).includes(row.lookup_hash)) matches.push({ tenant_id: row.tenant_id, contact_id: row.contact_id, id: row.id, kind });
  }
  return matches;
}

/** Inserts a sealed identifier directly, as the database owner (fixtures that bypass the app). */
export async function insertIdentifier(admin: Queryable, tenant: string, contact: string, kind: IdentifierKind, value: string) {
  const id = randomUUID();
  const { lookupHash, searchHash } = await identifierHashes(tenant, kind, value);
  await admin.query(`insert into contact_identifiers (tenant_id, id, contact_id, kind, value_envelope, lookup_hash, search_hash)
    values ($1, $2, $3, $4, $5::jsonb, $6, $7)`, [tenant, id, contact, kind, JSON.stringify(await sealIdentifier(value.trim(), identifierBinding(id, kind))), lookupHash, searchHash]);
  return id;
}

/** Opens one stored identifier for an assertion (tests only; the app opens values through the audited opener). */
export async function identifierValue(admin: Queryable, tenant: string, contact: string, kind: IdentifierKind = "email") {
  const { rows: [row] } = await admin.query<{ id: string; value_envelope: unknown }>(
    "select id, value_envelope from contact_identifiers where tenant_id = $1 and contact_id = $2 and kind = $3", [tenant, contact, kind]);
  return row ? openIdentifierEnvelope(row.value_envelope, identifierBinding(row.id, kind)) : null;
}

/** Replaces the stored value of one identifier in place (same id), as the database owner. */
export async function replaceIdentifier(admin: Queryable, tenant: string, contact: string, kind: IdentifierKind, value: string) {
  const { rows: [row] } = await admin.query<{ id: string }>("select id from contact_identifiers where tenant_id = $1 and contact_id = $2 and kind = $3", [tenant, contact, kind]);
  const { lookupHash, searchHash } = await identifierHashes(tenant, kind, value);
  await admin.query("update contact_identifiers set value_envelope = $4::jsonb, lookup_hash = $5, search_hash = $6 where tenant_id = $1 and id = $2 and kind = $3",
    [tenant, row.id, kind, JSON.stringify(await sealIdentifier(value.trim(), identifierBinding(row.id, kind))), lookupHash, searchHash]);
}
