import { and, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { contacts, crmCorrectionNotes, crmRightsRequests } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

/** Policy pack §7: the register holds codes and dates only, never request text or identity documents. */
export const rightsKinds = ["access", "erasure", "correction", "restriction", "objection", "portability"] as const;
/** Art. 12(3): why the one-month deadline was extended. */
export const extensionReasons = ["complexity", "number_of_requests"] as const;
/** Art. 12(4): why a request was refused. The answer to the person also names the right to complain to a supervisory authority. */
export const refusalReasons = ["manifestly_unfounded", "excessive", "identity_not_verified", "legal_exemption"] as const;

const instant = z.iso.datetime({ offset: true }).transform(value => new Date(value));
/** A request logged late (a letter received on 1 Nov, logged on 20 Nov) keeps its real receipt date, so the deadline runs from it. */
export const RECEIPT_BACKDATE_DAYS = 365;
const createInput = z.object({ kind: z.enum(rightsKinds), contactId: z.uuid().nullable().optional(), receivedAt: instant.optional() }).strict();
const updateInput = z.object({
  id: z.uuid(), version: z.number().int().min(1).max(2147483646),
  verification: z.enum(["pending", "verified", "failed"]),
  outcome: z.enum(["fulfilled", "refused", "withdrawn"]).nullable(),
  refusalReason: z.enum(refusalReasons).nullable().optional(),
  // Omitted keeps the current link; null removes it.
  contactId: z.uuid().nullable().optional(),
  // The only way to move the deadline (Art. 12(3)). Any other deadline change is refused here and by the database trigger.
  extension: z.object({ reason: z.enum(extensionReasons), deadline: instant }).strict().optional(),
}).strict().refine(input => input.outcome !== "fulfilled" || input.verification === "verified");

const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const contactMissing = () => new AccessError(404, message("Errors.thisContactIsNotAvailableInThisWorkspace"));

/** A rights request may name only a person of this ministry who is not erased. */
async function assertLinkable(tx: Transaction, tenant: string, contactId: string) {
  const [person] = await tx.select({ id: contacts.id }).from(contacts)
    .where(and(eq(contacts.tenantId, tenant), eq(contacts.id, contactId), isNull(contacts.erasedAt))).for("share");
  if (!person) throw contactMissing();
}

export function listRightsRequests(db: Database, user: string, workspace: string, page: string | null) {
  const offset = (z.coerce.number().int().min(1).max(10_000).parse(page ?? 1) - 1) * 50;
  return withTenant(db, user, z.uuid().parse(workspace), "connect:privacy", async (tx, tenant) => {
    // 0427: a request the person sent from Settings names them and carries their words while it is open.
    const rows = await tx.select({ ...getTableColumns(crmRightsRequests), contactName: contacts.name,
      personName: crmCorrectionNotes.personName, personEmail: crmCorrectionNotes.personEmail, wrong: crmCorrectionNotes.wrong, shouldBe: crmCorrectionNotes.shouldBe }).from(crmRightsRequests)
      .leftJoin(crmCorrectionNotes, and(eq(crmCorrectionNotes.tenantId, crmRightsRequests.tenantId), eq(crmCorrectionNotes.requestId, crmRightsRequests.id)))
      .leftJoin(contacts, and(eq(contacts.tenantId, crmRightsRequests.tenantId), eq(contacts.id, crmRightsRequests.contactId), isNull(contacts.erasedAt)))
      .where(eq(crmRightsRequests.tenantId, tenant))
      // Open ones first, the most urgent on top, across every page; then the closed ones, newest first.
      .orderBy(sql`${crmRightsRequests.outcome} is not null`, sql`case when ${crmRightsRequests.outcome} is null then ${crmRightsRequests.deadline} end`, desc(crmRightsRequests.receivedAt), desc(crmRightsRequests.id)).limit(51).offset(offset);
    return { requests: rows.slice(0, 50), hasMore: rows.length > 50 };
  });
}

export async function createRightsRequest(db: Database, user: string, workspace: string, raw: unknown) {
  const { kind, contactId, receivedAt } = createInput.parse(raw);
  if (receivedAt && (receivedAt.getTime() > Date.now() || receivedAt.getTime() < Date.now() - RECEIPT_BACKDATE_DAYS * 86_400_000)) {
    throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: "received_at" });
  }
  return withTenant(db, user, z.uuid().parse(workspace), "connect:privacy", async (tx, tenant) => {
    if (contactId) await assertLinkable(tx, tenant, contactId);
    // The deadline column is filled by the database trigger (one calendar month, UTC, from receipt).
    const [row] = await tx.insert(crmRightsRequests).values({
      tenantId: tenant, handlerId: user, kind, verification: "pending", contactId: contactId ?? null, ...(receivedAt ? { receivedAt } : {}),
    }).returning().catch((error: unknown) => {
      // The database refuses a receipt after its own clock: with app and database clocks apart, that is the same input error as above.
      const cause = (error as { cause?: { code?: string; message?: string } }).cause;
      if (receivedAt && cause?.code === "23514" && cause.message === "rights request deadline") {
        throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: "received_at" });
      }
      throw error;
    });
    return row;
  });
}

export async function updateRightsRequest(db: Database, user: string, workspace: string, raw: unknown) {
  const input = updateInput.parse(raw);
  const { id, version, verification, outcome } = input;
  if ((outcome === "refused") !== Boolean(input.refusalReason)) throw new AccessError(400, message("Errors.rightsRefusalReasonRequired"), { reason: "refusal_reason" });
  return withTenant(db, user, z.uuid().parse(workspace), "connect:privacy", async (tx, tenant) => {
    const filter = and(eq(crmRightsRequests.tenantId, tenant), eq(crmRightsRequests.id, id));
    const [current] = await tx.select({
      row: crmRightsRequests,
      // The same UTC month arithmetic as the database guard, read in this transaction rather than recomputed here.
      firstDeadline: sql<Date>`((${crmRightsRequests.receivedAt} at time zone 'UTC') + interval '1 month') at time zone 'UTC'`.mapWith(crmRightsRequests.deadline),
      latestDeadline: sql<Date>`((${crmRightsRequests.receivedAt} at time zone 'UTC') + interval '3 months') at time zone 'UTC'`.mapWith(crmRightsRequests.deadline),
      now: sql<Date>`statement_timestamp()`.mapWith(crmRightsRequests.deadline),
    }).from(crmRightsRequests).where(filter).for("update");
    if (!current) throw missing();
    const { row } = current;
    if (row.version !== version) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    // Deadline columns are written only for an extension: echoing the stored value back would lose its microseconds.
    let extension: { deadline: Date; extensionReason: typeof extensionReasons[number] } | Record<string, never> = {};
    if (input.extension) {
      const { reason, deadline: wanted } = input.extension;
      if (row.extensionReason || row.outcome || outcome || current.now >= current.firstDeadline
        || wanted <= row.deadline || wanted > current.latestDeadline) {
        throw new AccessError(409, message("Errors.rightsExtensionNotAllowed"), { reason: "extension_not_allowed" });
      }
      extension = { deadline: wanted, extensionReason: reason };
    }
    let contactId = row.contactId;
    if (input.contactId !== undefined && input.contactId !== row.contactId) {
      if (row.outcome) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "closed" });
      if (input.contactId) await assertLinkable(tx, tenant, input.contactId);
      contactId = input.contactId;
    }
    const [updated] = await tx.update(crmRightsRequests).set({
      handlerId: user, verification, ...extension, outcome, contactId,
      refusalReason: outcome === "refused" ? input.refusalReason ?? null : null,
      closedAt: outcome ? row.closedAt ?? new Date() : null,
      version: version + 1,
    }).where(filter).returning();
    return updated;
  });
}
