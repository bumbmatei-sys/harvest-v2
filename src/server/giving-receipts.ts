import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { auditLogs, givingReceiptNumbers, givingReceiptSettings, ministryLocations, ministryProfileFields, workspaces } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { loadLiveContact } from "./contacts";
import { giftForReceipt, givingSummary, personGivingEntries, requireGivingContactAccess, type GivingEntry } from "./giving-history";
import { mergeSave } from "./changed-meanwhile";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const settingsInput = z.object({ footer: z.string().trim().max(1000), was: z.string().max(1000).optional() }).strict();
export const statementYear = z.coerce.number().int().min(1900).max(9998);

export function readReceiptFooter(db: Database, user: string, workspace: string) {
  return withTenant(db, user, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenantId) => {
    const [settings] = await tx.select({ footer: givingReceiptSettings.footer }).from(givingReceiptSettings)
      .where(eq(givingReceiptSettings.tenantId, tenantId));
    return { footer: settings?.footer ?? "" };
  });
}

export function saveReceiptFooter(db: Database, user: string, workspace: string, data: unknown) {
  const input = settingsInput.parse(data);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId) => {
    await tx.insert(givingReceiptSettings).values({ tenantId }).onConflictDoNothing();
    const [stored] = await tx.select({ footer: givingReceiptSettings.footer }).from(givingReceiptSettings).where(eq(givingReceiptSettings.tenantId, tenantId)).for("update");
    const { footer } = mergeSave<{ footer: string }>(input.was === undefined ? undefined : { footer: input.was }, { footer: input.footer }, stored);
    await tx.update(givingReceiptSettings).set({ footer }).where(eq(givingReceiptSettings.tenantId, tenantId));
    return { footer };
  });
}

async function receiptHeader(tx: Transaction, tenantId: string) {
  // Lock the ministry's counter once per document request. An existing issuance keeps its number and does not advance it.
  await tx.insert(givingReceiptSettings).values({ tenantId }).onConflictDoNothing();
  const [settings] = await tx.select().from(givingReceiptSettings).where(eq(givingReceiptSettings.tenantId, tenantId)).for("update");
  const [profileName] = await tx.select({ value: ministryProfileFields.value }).from(ministryProfileFields)
    .where(and(eq(ministryProfileFields.tenantId, tenantId), eq(ministryProfileFields.field, "name")));
  const [workspace] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
  const [address] = await tx.select({
    address1: ministryLocations.address1, address2: ministryLocations.address2, city: ministryLocations.city,
    region: ministryLocations.region, postalCode: ministryLocations.postalCode, country: ministryLocations.country,
  }).from(ministryLocations).where(eq(ministryLocations.tenantId, tenantId))
    .orderBy(desc(ministryLocations.primary), asc(ministryLocations.createdAt), asc(ministryLocations.id)).limit(1);
  return { ministry: { name: typeof profileName?.value === "string" ? profileName.value : workspace.name, address: address ?? null },
    message: "Thank you for your gift", footer: settings.footer };
}

type ReceiptSubject = { entryId: string } | { contactId: string; year: number; currency: string };
async function receiptNumber(tx: Transaction, tenantId: string, subject: ReceiptSubject) {
  const where = "entryId" in subject ? eq(givingReceiptNumbers.entryId, subject.entryId)
    : and(eq(givingReceiptNumbers.contactId, subject.contactId), eq(givingReceiptNumbers.year, subject.year),
      eq(givingReceiptNumbers.currency, subject.currency));
  const [existing] = await tx.select({ number: givingReceiptNumbers.number }).from(givingReceiptNumbers)
    .where(and(eq(givingReceiptNumbers.tenantId, tenantId), where));
  if (existing) return existing.number.toString();
  const [counter] = await tx.update(givingReceiptSettings).set({ lastNumber: sql`${givingReceiptSettings.lastNumber} + 1` })
    .where(eq(givingReceiptSettings.tenantId, tenantId)).returning({ number: givingReceiptSettings.lastNumber });
  await tx.insert(givingReceiptNumbers).values({ tenantId, ...subject, number: counter.number });
  return counter.number.toString();
}

export function giftReceipt(db: Database, user: string, workspace: string, entryId: string) {
  const id = uuidInput.parse(entryId);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenant, _role, access) => {
    const { contactId, supporterName, ...gift } = await giftForReceipt(tx, tenant, id);
    let donorName = supporterName;
    if (contactId) {
      requireGivingContactAccess(access);
      donorName = (await loadLiveContact(tx, tenant, contactId, "share")).name;
    }
    const header = await receiptHeader(tx, tenant);
    const number = await receiptNumber(tx, tenant, { entryId: id });
    await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: "giving.receipt.read", targetId: id });
    return { ...header, number, donorName, donorId: contactId, gift };
  });
}

export function yearlyGivingStatement(db: Database, user: string, workspace: string, contactId: string, calendarYear: unknown) {
  const person = uuidInput.parse(contactId), year = statementYear.parse(calendarYear);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenant, _role, access) => {
    requireGivingContactAccess(access);
    const contact = await loadLiveContact(tx, tenant, person, "share");
    const header = await receiptHeader(tx, tenant);
    const entries = await personGivingEntries(tx, tenant, person, year);
    const grouped = new Map<string, GivingEntry[]>();
    for (const entry of entries) {
      const group = grouped.get(entry.currency) ?? [];
      group.push(entry);
      grouped.set(entry.currency, group);
    }
    const statements = [];
    for (const [currency, gifts] of [...grouped].sort(([a], [b]) => a.localeCompare(b))) {
      const number = await receiptNumber(tx, tenant, { contactId: person, year, currency });
      statements.push({ number, currency, amountCents: givingSummary(gifts).totals[0].amountCents, entries: gifts });
    }
    if (!statements.length) throw new AccessError(404, message("MinistryHome.noGifts"), { reason: "no_gifts_in_year" });
    await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: "giving.statement.read", metadata: { year: String(year), currencyCount: String(statements.length) } });
    return { ...header, year, donorName: contact.name, statements };
  });
}
