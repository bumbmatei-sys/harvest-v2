import type { Pool, PoolClient } from "pg";
import { crmContactKeyVersion, crmLookupKeyVersion, identifierBinding, identifierHashes, identifierKinds, openIdentifierEnvelope, rewrapIdentifier, sealIdentifier,
  type CrmKeyEnvironment, type IdentifierKind } from "./crm-contact-crypto";
import { CRM_DECRYPT_ACTION } from "./crm-contact-decrypt";

// HC-DEC5 part 2: operator jobs for CRM email addresses, phone numbers and handles. They run as the database owner (the
// migration connection), never as the app or worker role: the quarantine table from the CRM encryption migration (`*_crm_contact_encryption`) grants nothing to
// either. Every batch that reads a value writes one counts-only audit row in the same transaction.

export type MaintenanceMode = "check" | "run";
export type SealResult = { sealed: number; conflicts: number; invalid: number; remaining: number };
export type RotationResult = { rotated: number; failed: number; remaining: number };

const BATCH = 200;
const kindOf = (kind: string): IdentifierKind => {
  if (!(identifierKinds as readonly string[]).includes(kind)) throw new Error("CRM_IDENTIFIER_KIND_INVALID");
  return kind as IdentifierKind;
};

async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let destroy = false;
  try {
    await client.query("begin");
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => { destroy = true; });
    throw error;
  } finally { client.release(destroy); }
}

/** Opens the owner-only maintenance policy (the CRM encryption migration) and the ministry scope for this transaction only. */
async function scope(client: PoolClient, tenant: string | null) {
  await client.query("select set_config('app.crm_maintenance', 'on', true) is not null");
  if (tenant) await client.query("select set_config('app.tenant_id', $1, true) is not null", [tenant]);
}

async function audit(client: PoolClient, tenant: string, purpose: "seal-backfill" | "key-rotation", count: number) {
  await client.query("insert into public.audit_logs (tenant_id, actor_id, action, target_id, metadata) values ($1, null, $2, null, $3::jsonb)",
    [tenant, CRM_DECRYPT_ACTION, JSON.stringify({ purpose, count: String(count) })]);
}

/** Refuses to run without both key families, so a half-configured operator never seals under one family only. */
function requireKeys(env?: CrmKeyEnvironment) {
  if (!crmContactKeyVersion(env) || !crmLookupKeyVersion(env)) throw new Error("CRM_CONTACT_KEYS_UNAVAILABLE");
}

/**
 * Seals the rows that the CRM encryption migration (`*_crm_contact_encryption`) moved into contact_identifiers_unsealed and deletes each plain row in the same
 * transaction as its sealed copy. A value whose fingerprint another person of the ministry already holds (two spellings
 * that normalize alike) stays in quarantine and is counted as a conflict for a person to resolve.
 */
export async function sealQuarantinedIdentifiers(pool: Pool, mode: MaintenanceMode, env?: CrmKeyEnvironment): Promise<SealResult> {
  requireKeys(env);
  const result: SealResult = { sealed: 0, conflicts: 0, invalid: 0, remaining: 0 };
  const count = async () => Number((await pool.query<{ n: string }>("select count(*)::text as n from public.contact_identifiers_unsealed")).rows[0].n);
  if (mode === "check") return { ...result, remaining: await count() };
  const tenants = (await pool.query<{ tenant_id: string }>("select distinct tenant_id from public.contact_identifiers_unsealed order by 1")).rows;
  for (const { tenant_id: tenant } of tenants) {
    let after = "00000000-0000-0000-0000-000000000000";
    for (;;) {
      const batch = await transaction(pool, async (client) => {
        await scope(client, tenant);
        const { rows } = await client.query<{ id: string; contact_id: string; kind: string; value: string }>(
          `select id, contact_id, kind, value from public.contact_identifiers_unsealed where tenant_id = $1 and id > $2
           order by id limit ${BATCH} for update`, [tenant, after]);
        if (!rows.length) return null;
        await audit(client, tenant, "seal-backfill", rows.length);
        for (const row of rows) {
          let envelope, hashes;
          try {
            const kind = kindOf(row.kind);
            envelope = await sealIdentifier(row.value.trim(), identifierBinding(row.id, kind), env);
            hashes = await identifierHashes(tenant, kind, row.value, env);
          } catch { result.invalid++; continue; }
          await client.query("savepoint seal_row");
          try {
            await client.query(`insert into public.contact_identifiers (tenant_id, id, contact_id, kind, value_envelope, lookup_hash, search_hash)
              values ($1, $2, $3, $4, $5::jsonb, $6, $7)`, [tenant, row.id, row.contact_id, row.kind, JSON.stringify(envelope), hashes.lookupHash, hashes.searchHash]);
            await client.query("delete from public.contact_identifiers_unsealed where tenant_id = $1 and id = $2", [tenant, row.id]);
            await client.query("release savepoint seal_row");
            result.sealed++;
          } catch (error) {
            await client.query("rollback to savepoint seal_row");
            if ((error as { code?: string }).code !== "23505") throw error;
            result.conflicts++;
          }
        }
        return rows.at(-1)!.id;
      });
      if (!batch) break;
      after = batch;
    }
  }
  return { ...result, remaining: await count() };
}

/**
 * Key rotation: re-wraps every envelope under the current encryption key and recomputes both fingerprints under the
 * current fingerprint key. Reports the rows still under an older version; an old key may be removed only at zero.
 */
export async function rotateCrmIdentifiers(pool: Pool, mode: MaintenanceMode, env?: CrmKeyEnvironment): Promise<RotationResult> {
  requireKeys(env);
  const sealing = crmContactKeyVersion(env)!, lookup = crmLookupKeyVersion(env)!;
  const stale = `(value_envelope->>'keyVersion' <> $1 or split_part(lookup_hash, ':', 1) <> $2)`;
  const tenants = await transaction(pool, async (client) => {
    await scope(client, null);
    return (await client.query<{ tenant_id: string }>("select distinct tenant_id from public.contact_identifiers order by 1")).rows;
  });
  const remaining = async () => {
    let total = 0;
    for (const { tenant_id: tenant } of tenants) {
      total += await transaction(pool, async (client) => {
        await scope(client, tenant);
        return Number((await client.query<{ n: string }>(`select count(*)::text as n from public.contact_identifiers where tenant_id = $3 and ${stale}`,
          [sealing, lookup, tenant])).rows[0].n);
      });
    }
    return total;
  };
  const result: RotationResult = { rotated: 0, failed: 0, remaining: 0 };
  if (mode === "check") return { ...result, remaining: await remaining() };
  for (const { tenant_id: tenant } of tenants) {
    let after = "00000000-0000-0000-0000-000000000000";
    for (;;) {
      const last = await transaction(pool, async (client) => {
        await scope(client, tenant);
        const { rows } = await client.query<{ id: string; kind: string; value_envelope: unknown }>(
          `select id, kind, value_envelope from public.contact_identifiers where tenant_id = $3 and id > $4 and ${stale}
           order by id limit ${BATCH} for update`, [sealing, lookup, tenant, after]);
        if (!rows.length) return null;
        await audit(client, tenant, "key-rotation", rows.length);
        for (const row of rows) {
          try {
            const kind = kindOf(row.kind);
            const value = await openIdentifierEnvelope(row.value_envelope, identifierBinding(row.id, kind), env);
            const envelope = await rewrapIdentifier(row.value_envelope, env);
            const hashes = await identifierHashes(tenant, kind, value, env);
            await client.query("update public.contact_identifiers set value_envelope = $3::jsonb, lookup_hash = $4, search_hash = $5 where tenant_id = $1 and id = $2",
              [tenant, row.id, JSON.stringify(envelope), hashes.lookupHash, hashes.searchHash]);
            result.rotated++;
          } catch { result.failed++; }
        }
        return rows.at(-1)!.id;
      });
      if (!last) break;
      after = last;
    }
  }
  return { ...result, remaining: await remaining() };
}
