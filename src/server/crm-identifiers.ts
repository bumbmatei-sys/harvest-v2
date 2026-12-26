import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { contactIdentifiers } from "../db/schema";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { crmContactKeysAvailable, identifierBinding, identifierKinds, lookupHashes, normalizeIdentifier, openIdentifierEnvelope, searchHashes, sealIdentifier, sqlLookupKeys, type IdentifierKind } from "./crm-contact-crypto";
import { openIdentifiers, type CrmDecryptPurpose } from "./crm-contact-decrypt";

// HC-DEC5 part 2: the one place the application reads and writes CRM email addresses, phone numbers and social handles.
// Stored rows hold an envelope and fingerprints only (the CRM encryption migration). Matching runs in the database under the derived
// fingerprint keys installed for the current transaction; values are opened only through the audited opener.

export type IdentifierValues = Partial<Record<IdentifierKind, string>>;
export type OpenIdentifier = { id: string; tenantId: string; contactId: string; kind: IdentifierKind; value: string };
type Executor = Pick<Transaction, "execute">;

/** Installs the derived fingerprint keys for this transaction only (never a root or encryption key). */
export async function installCrmLookupKeys(tx: Executor) {
  await tx.execute(sql`select set_config('app.crm_lookup_keys', ${await sqlLookupKeys()}, true)`);
}

const check = (kind: IdentifierKind, normalized: string) => createHash("sha256").update(`${kind}:${normalized}`, "utf8").digest("hex");
/**
 * Seals the given values for database functions that may insert them, and installs them with the fingerprint keys for this
 * transaction (app.crm_sealed). Each bundle carries a fresh row id, the envelope bound to it, and a check that ties it to the
 * exact normalized value, so a function cannot store an envelope sealed for another value.
 */
export async function installSealedIdentifiers(tx: Executor, values: IdentifierValues) {
  const { lookupKeys, sealed } = await sealedIdentifierSettings(values);
  await tx.execute(sql`select set_config('app.crm_lookup_keys', ${lookupKeys}, true), set_config('app.crm_sealed', ${sealed}, true)`);
}

/** The two transaction settings installSealedIdentifiers writes, for callers that hold a raw database client. */
export async function sealedIdentifierSettings(values: IdentifierValues) {
  const entries = await Promise.all(identifierKinds.flatMap((kind) => {
    const raw = values[kind]?.trim();
    if (!raw) return [];
    return [(async () => {
      const id = randomUUID(), normalized = normalizeIdentifier(kind, raw);
      return [kind, { id, check: check(kind, normalized), envelope: await sealIdentifier(raw, identifierBinding(id, kind)) }] as const;
    })()];
  }));
  return { lookupKeys: await sqlLookupKeys(), sealed: JSON.stringify(Object.fromEntries(entries)) };
}

/**
 * Adds identifiers to a contact. A value whose fingerprint already belongs to a contact of the ministry (under any key version)
 * raises a unique violation, like the old unique index. With skipExisting, such a value is left out instead.
 */
export async function insertIdentifiers(tx: Executor, tenantId: string, contactId: string, values: IdentifierValues, skipExisting = false) {
  const kinds = identifierKinds.filter((kind) => values[kind]?.trim());
  if (!kinds.length) return [] as IdentifierKind[];
  await installSealedIdentifiers(tx, values);
  const added: IdentifierKind[] = [];
  for (const kind of kinds) {
    const { rows } = await tx.execute<{ added: boolean }>(sql`select public.crm_identifier_insert(${tenantId}::uuid, ${contactId}::uuid, ${kind}, ${values[kind]!.trim()}, ${skipExisting}) as added`);
    if (rows[0]?.added) added.push(kind);
  }
  return added;
}

/** Opens the identifiers of the given contacts for a signed-in person, with one counts-only audit row. */
export async function readIdentifiers(tx: Transaction, actor: { tenantId: string; userId: string }, purpose: CrmDecryptPurpose, contactIds: readonly string[], kinds?: readonly IdentifierKind[]): Promise<OpenIdentifier[]> {
  if (!contactIds.length) return [];
  const rows = await tx.select({ id: contactIdentifiers.id, tenantId: contactIdentifiers.tenantId, contactId: contactIdentifiers.contactId, kind: contactIdentifiers.kind, valueEnvelope: contactIdentifiers.valueEnvelope })
    .from(contactIdentifiers).where(and(eq(contactIdentifiers.tenantId, actor.tenantId), inArray(contactIdentifiers.contactId, [...contactIds]), kinds ? inArray(contactIdentifiers.kind, [...kinds]) : undefined));
  return openIdentifiers(tx, actor, purpose, rows);
}

/**
 * Opens every identifier of one contact and hands the values to the database for this transaction (app.crm_opened), for the
 * functions that need them (erasure scrub, merge). The database verifies each value against the stored fingerprint.
 */
export async function installOpenedIdentifiers(tx: Transaction, actor: { tenantId: string; userId: string }, purpose: CrmDecryptPurpose, contactIds: readonly string[], kinds?: readonly IdentifierKind[]) {
  const opened = await readIdentifiers(tx, actor, purpose, contactIds, kinds);
  // Nothing opened needs no key: erasure and merge of a person without sealed values work where no CRM key is configured.
  if (opened.length) await installCrmLookupKeys(tx);
  await tx.execute(sql`select set_config('app.crm_opened', ${JSON.stringify(opened.map((row) => ({ id: row.id, normalized: normalizeIdentifier(row.kind, row.value) })))}, true)`);
  return opened;
}

const hashArray = (values: string[]) => sql`${`{${values.join(",")}}`}::text[]`;

/** A condition: the contact has an identifier of this kind equal to the raw value (any capitals, any phone separators). */
export async function identifierEquals(tenantId: string, contactColumn: SQL, kind: IdentifierKind, value: string) {
  return sql`exists (select 1 from contact_identifiers i where i.tenant_id = ${tenantId}::uuid and i.contact_id = ${contactColumn}
    and i.kind = ${kind} and i.lookup_hash = any(${hashArray(await lookupHashes(tenantId, kind, value))}))`;
}

/**
 * What a free-text search can match without plain text: a whole email address, phone number or handle exactly (any capitals,
 * any phone separators), an email domain ("@example.org" or "example.org"), or the last four digits of a phone number.
 * The fingerprints are computed here, so a search needs no key in the database.
 */
export async function identifierSearch(tenantId: string, contactColumn: SQL, raw: string): Promise<SQL | undefined> {
  const query = raw.trim();
  if (!query || !crmContactKeysAvailable()) return undefined;
  const conditions: SQL[] = [];
  const match = (kind: IdentifierKind, column: "lookup_hash" | "search_hash", hashes: string[]) =>
    sql`exists (select 1 from contact_identifiers i where i.tenant_id = ${tenantId}::uuid and i.contact_id = ${contactColumn} and i.kind = ${kind}
      and i.${sql.raw(column)} = any(${hashArray(hashes)}))`;
  if (/^[^@\s]+@[^@\s]+$/.test(query)) conditions.push(match("email", "lookup_hash", await lookupHashes(tenantId, "email", query)));
  const domain = query.replace(/^@/, "").toLowerCase();
  if (/^[^@\s]+\.[^@\s]+$/.test(domain) && (query.startsWith("@") || !query.includes("@"))) conditions.push(match("email", "search_hash", await searchHashes(tenantId, "email", domain)));
  const digits = query.replace(/[\s().-]/g, "");
  if (/^\d{4}$/.test(digits)) conditions.push(match("phone", "search_hash", await searchHashes(tenantId, "phone", digits)));
  else if (/^\+?\d{7,15}$/.test(digits)) conditions.push(match("phone", "lookup_hash", await lookupHashes(tenantId, "phone", digits.startsWith("+") ? digits : `+${digits}`)));
  if (/^@?[a-z0-9_][a-z0-9_.:-]*$/i.test(query)) conditions.push(match("social", "lookup_hash", await lookupHashes(tenantId, "social", query)));
  return conditions.length ? sql`(${sql.join(conditions, sql` or `)})` : undefined;
}

const released = z.object({ id: z.uuid(), envelope: z.unknown() }).strict();

/**
 * Worker sends (no signed-in person): the address comes from a database function that commits its own counts-only audit
 * row before it releases the ciphertext (newsletter_delivery_address, newsletter_automation_address). Call it outside the
 * transaction that uses the value, so that row is committed first. Returns null when there is nothing to send to.
 */
export async function releaseWorkerEmail(pool: Pick<Pool, "query">, fn: "newsletter_delivery_address" | "newsletter_automation_address", ids: readonly string[]) {
  const { rows: [row] } = await pool.query<{ released: unknown }>(`select public.${fn}($1,$2,$3) as released`, [...ids]);
  if (row?.released == null) return null;
  const parsed = released.parse(row.released);
  return { id: parsed.id, normalized: normalizeIdentifier("email", await openIdentifierEnvelope(parsed.envelope, identifierBinding(parsed.id, "email"))) };
}

/** Hands a released address and the fingerprint keys to the database for the current transaction of a worker client. */
export async function installWorkerOpened(client: Pick<PoolClient, "query">, address: { id: string; normalized: string } | null) {
  await client.query("select set_config('app.crm_lookup_keys',$1,true) is not null", [await sqlLookupKeys()]);
  await client.query("select set_config('app.crm_opened',$1,true) is not null", [JSON.stringify(address ? [address] : [])]);
}
