import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

// Founder decision 1 Dec 2026 (docs/decisions/crm-inactivity-review-2026-12-01.md): CRM people are kept until the ministry erases them,
// and anyone with no activity for 24 months is flagged for review. This lists the flagged people for owners and admins. It deletes
// nothing and returns no email, phone or other contact detail.
export const inactivityPageSize = 50;
const pageInput = z.coerce.number().int().min(1).max(10_000);
const unavailable = () => new AccessError(404, message("Errors.pageNotFound"));

// `flaggedAt` is when the retention sweep raised the stored flag; null until a sweep has run (the list itself does not wait for it).
export type InactiveContact = { id: string; name: string; lastActivityAt: string; flaggedAt: string | null };
type Row = { contact_id: string | null; name: string | null; last_activity_at: string | Date | null; flagged_at: string | Date | null; total: number };
const iso = (value: string | Date) => new Date(value).toISOString();

/**
 * One page (50) of the ministry's people due for the inactivity review, oldest activity first: the people dormant longest are the
 * strongest candidates for erasure, and the order is stable while nobody acts. "Due" is computed when the list is read (live contact,
 * last activity 24 months ago or older), so the list works before any sweep has run and a person with fresh activity drops out at once. Owner/admin only (the erasure capability, which no area grants); everyone else gets the same
 * not-available answer as for a ministry they cannot see. Each read writes one audit row with counts only.
 */
export async function listInactiveContacts(db: Database, user: string, workspace: string, page: string | null) {
  const pageNumber = pageInput.parse(page ?? 1);
  try {
    return await withTenant(db, user, z.uuid().parse(workspace), "contacts:erase", async (tx, tenantId) => {
      const { rows } = await tx.execute<Row>(sql`
        select contact_id, name, last_activity_at, flagged_at, total
        from public.crm_inactive_contacts(${tenantId}::uuid, ${inactivityPageSize}::integer, ${(pageNumber - 1) * inactivityPageSize}::integer)`);
      const total = rows[0]?.total ?? 0;
      const contacts: InactiveContact[] = rows.flatMap((row) => row.contact_id === null ? [] : [{
        id: row.contact_id, name: row.name ?? "", lastActivityAt: iso(row.last_activity_at!), flaggedAt: row.flagged_at === null ? null : iso(row.flagged_at),
      }]);
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "contact.inactivity_review.read",
        metadata: { page: String(pageNumber), returned: String(contacts.length), total: String(total) } });
      return { contacts, total, page: pageNumber, hasMore: (pageNumber - 1) * inactivityPageSize + contacts.length < total };
    });
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw unavailable();
    throw error;
  }
}
