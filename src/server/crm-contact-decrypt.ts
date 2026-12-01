import type { Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { identifierBinding, openIdentifierEnvelope, type CrmKeyEnvironment, type IdentifierKind } from "./crm-contact-crypto";

// HC-DEC5: the single audited path that turns sealed CRM contact details back into text.
// Every call that opens at least one value first writes one insert-only audit row in the same transaction:
// the purpose and the count, never a value, a hash or an envelope (policy pack §6 item 7). The values are
// opened only after that insert succeeded, and they leave the server only if the transaction commits.
export const crmDecryptPurposes = [
  "crm-view", "crm-export", "crm-merge", "crm-assistant", "crm-company-domain",
  "ads-hash", "newsletter-delivery", "subject-access", "key-rotation",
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
  if (!rows.length) return [];
  if (rows.some((row) => row.tenantId !== actor.tenantId)) throw new Error("CRM_DECRYPT_SCOPE_INVALID");
  await tx.insert(auditLogs).values({
    tenantId: actor.tenantId, actorId: actor.userId, action: CRM_DECRYPT_ACTION,
    metadata: { purpose, count: String(rows.length) },
  });
  return Promise.all(rows.map(async ({ valueEnvelope, ...row }) => ({
    ...row, value: await openIdentifierEnvelope(valueEnvelope, identifierBinding(row.tenantId, row.id, row.kind), env),
  })));
}
