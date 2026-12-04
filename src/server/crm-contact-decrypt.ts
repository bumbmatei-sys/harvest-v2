import type { Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { identifierBinding, openIdentifierEnvelope, type CrmKeyEnvironment, type IdentifierKind } from "./crm-contact-crypto";

// HC-DEC5: the single audited path that turns sealed CRM contact details back into text for a signed-in person.
// Every call that opens at least one value first writes one insert-only audit row in the same transaction:
// the purpose and the count, never a value, a hash or an envelope (policy pack §6 item 7). Values are opened only
// after that insert succeeded.
//
// Caller rule: opened values leave the server, or reach anything outside the database, only after the transaction
// commits (the audit row commits with it). Paths that send values out (email delivery, provider uploads) or run with no
// signed-in person get their ciphertext from a database function that commits the audit row before release instead.
export const crmDecryptPurposes = [
  "crm-view", "crm-export", "crm-merge", "crm-erasure", "crm-assistant", "crm-import", "newsletter-audience", "newsletter-preference",
  "ads-hash", "subject-access",
] as const;
export type CrmDecryptPurpose = typeof crmDecryptPurposes[number];
export const CRM_DECRYPT_ACTION = "privacy.contact_decrypt";

export type SealedIdentifier = { id: string; tenantId: string; kind: IdentifierKind; valueEnvelope: unknown };
export type OpenedIdentifier<T extends SealedIdentifier> = Omit<T, "valueEnvelope"> & { value: string };
export type DecryptActor = { tenantId: string; userId: string };

/** Fails closed: a missing audit, a foreign-ministry row, a wrong binding or a missing key throws and releases nothing. */
export async function openIdentifiers<T extends SealedIdentifier>(
  tx: Transaction, actor: DecryptActor, purpose: CrmDecryptPurpose, rows: readonly T[], env?: CrmKeyEnvironment,
): Promise<OpenedIdentifier<T>[]> {
  if (!crmDecryptPurposes.includes(purpose)) throw new Error("CRM_DECRYPT_PURPOSE_INVALID");
  if (!actor.userId) throw new Error("CRM_DECRYPT_ACTOR_REQUIRED");
  if (!rows.length) return [];
  if (rows.some((row) => row.tenantId !== actor.tenantId)) throw new Error("CRM_DECRYPT_SCOPE_INVALID");
  await tx.insert(auditLogs).values({
    tenantId: actor.tenantId, actorId: actor.userId, action: CRM_DECRYPT_ACTION,
    metadata: { purpose, count: String(rows.length) },
  });
  return Promise.all(rows.map(async ({ valueEnvelope, ...row }) => ({
    ...row, value: await openIdentifierEnvelope(valueEnvelope, identifierBinding(row.id, row.kind), env),
  })));
}
