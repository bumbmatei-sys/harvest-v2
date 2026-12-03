import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, contacts, crmContactRestrictions } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

/**
 * Art. 18 restriction of processing (policy pack §7): an owner or admin marks one person as restricted, and mayContact then refuses every
 * purpose and channel for them until the mark is lifted. Setting and lifting are audited (contact.restrict / contact.unrestrict, the actor and
 * the person only); contact erasure clears those audit rows like every other contact.* row.
 */
const restrictionInput = z.object({ restricted: z.boolean() }).strict();
const contactMissing = () => new AccessError(404, message("Errors.thisContactIsNotAvailableInThisWorkspace"));

async function current(tx: Transaction, tenant: string, contact: string) {
  const [row] = await tx.select({ restrictedAt: crmContactRestrictions.restrictedAt }).from(crmContactRestrictions)
    .where(and(eq(crmContactRestrictions.tenantId, tenant), eq(crmContactRestrictions.contactId, contact)));
  return { restricted: Boolean(row), restrictedAt: row?.restrictedAt ?? null };
}

async function findPerson(tx: Transaction, tenant: string, contact: string, lock: boolean) {
  const query = tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.tenantId, tenant), eq(contacts.id, contact), isNull(contacts.erasedAt)));
  const [person] = lock ? await query.for("update") : await query;
  if (!person) throw contactMissing();
}

export async function getContactRestriction(db: Database, user: string, workspace: string, contactId: string) {
  const contact = z.uuid().parse(contactId);
  return withTenant(db, user, z.uuid().parse(workspace), "connect:privacy", async (tx, tenant) => {
    await findPerson(tx, tenant, contact, false);
    return current(tx, tenant, contact);
  });
}

/** Mark or unmark one person as restricted. Idempotent: repeating the same state writes nothing and no audit row. */
export async function setContactRestriction(db: Database, user: string, workspace: string, contactId: string, raw: unknown) {
  const contact = z.uuid().parse(contactId);
  const { restricted } = restrictionInput.parse(raw);
  return withTenant(db, user, z.uuid().parse(workspace), "connect:privacy", async (tx, tenant) => {
    // The person row lock orders this against a send that locks the same person before calling mayContact.
    await findPerson(tx, tenant, contact, true);
    const changed = restricted
      ? await tx.insert(crmContactRestrictions).values({ tenantId: tenant, contactId: contact }).onConflictDoNothing().returning()
      : await tx.delete(crmContactRestrictions).where(and(eq(crmContactRestrictions.tenantId, tenant), eq(crmContactRestrictions.contactId, contact))).returning();
    if (changed.length) {
      await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: restricted ? "contact.restrict" : "contact.unrestrict", targetId: contact });
    }
    return current(tx, tenant, contact);
  });
}
