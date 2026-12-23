import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import {
  auditLogs, companies, contactCompanyLinks, contactConsents, contactFirstSources, contactFormSources, contactSourceEvents,
  contacts, crmContactRestrictions, crmNotes, crmPipelineStages, crmRightsRequests, crmTasks, followUpCases, givingReceiptNumbers, givingRecurrences, newsletterLists, newsletterSubscribers,
  newsletterSubscriptions, opportunities,
} from "../db/schema";
import type { FieldDefinition, FieldValue } from "../lib/crm-fields";
import { message } from "../i18n/messages";
import { loadRecordValues } from "./crm-fields";
import { loadDefinitions } from "./crm-filters";
import { readIdentifiers } from "./crm-identifiers";
import { personGivingEntries } from "./giving-history";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

/** Each collection stops at this many rows; a truncated collection is named in `notes.truncated`, never silently cut. */
export const CONTACT_EXPORT_LIMIT = 1000;

/**
 * Records that reference a person but are not in this export. The privacy handler checks each before answering (runbook step 6); they are
 * listed by fixed code so the export never claims to be complete when it is not.
 */
export const notIncluded = [
  "connect_responses", "crm_form_responses", "crm_associations", "ad_leads", "fundraising_pledges", "volunteer_records",
  "bio_messages", "social_inbox_items", "office_references", "newsletter_deliveries", "newsletter_automation_runs", "import_rows",
] as const;

const notReady = (reason: string) => new AccessError(409, message("Errors.rightsExportNotReady"), { reason });

async function bounded<T>(rows: Promise<T[]>, name: string, truncated: string[]) {
  const list = await rows;
  if (list.length > CONTACT_EXPORT_LIMIT) { truncated.push(name); return list.slice(0, CONTACT_EXPORT_LIMIT); }
  return list;
}

/** Custom values as label and value. A relation to another person names no one (third-party data); a company relation shows its name. */
function customValues(definitions: FieldDefinition[], values: Record<string, FieldValue>, related: Map<string, string>) {
  return definitions.filter((field) => values[field.key] !== undefined && values[field.key] !== null).map((field) => {
    const value = values[field.key];
    if (field.type === "relation") {
      return field.relationTarget === "company"
        ? { field: field.label, type: field.type, value: related.get(String(value)) ?? null }
        : { field: field.label, type: field.type, value: null, omitted: "third_party" as const };
    }
    if (field.type === "select" || field.type === "multi_select") {
      const list = Array.isArray(value) ? value : [String(value)];
      return { field: field.label, type: field.type, value: list.map((item) => field.options.find((option) => option.value === item)?.label ?? item) };
    }
    return { field: field.label, type: field.type, value };
  });
}

async function collect(tx: Transaction, user: string, tenant: string, contact: string, truncated: string[]) {
  const limit = CONTACT_EXPORT_LIMIT + 1;
  const [person] = await tx.select({ name: contacts.name, notes: contacts.notes, kinds: contacts.kinds, formLabels: contacts.formLabels, createdAt: contacts.createdAt,
    updatedAt: contacts.updatedAt }).from(contacts).where(and(eq(contacts.tenantId, tenant), eq(contacts.id, contact), isNull(contacts.erasedAt)));
  if (!person) throw notReady("contact_unavailable");
  // Contact details are sealed (HC-DEC5): they are opened only through the audited opener, which writes one counts-only
  // privacy.contact_decrypt row in this transaction before releasing any value. At most one per kind, so no cap applies.
  const identifiers = (await readIdentifiers(tx, { tenantId: tenant, userId: user }, "subject-access", [contact]))
    .map(({ kind, value }) => ({ kind, value })).sort((a, b) => a.kind.localeCompare(b.kind));
  // The consent ledger with each row's own source and evidence (owner/admin definer), never staff user ids.
  const evidence = new Map((await tx.execute<{ id: string; source: string | null; evidence: string | null }>(
    sql`select id, source, evidence from public.crm_consent_evidence(${tenant}::uuid, ${contact}::uuid)`)).rows.map((row) => [row.id, row]));
  const consents = (await bounded(tx.select({ id: contactConsents.id, purpose: contactConsents.purpose, channel: contactConsents.channel,
    status: contactConsents.status, noticeVersion: contactConsents.noticeVersion, occurredAt: contactConsents.occurredAt, recordedAt: contactConsents.recordedAt })
    .from(contactConsents).where(and(eq(contactConsents.tenantId, tenant), eq(contactConsents.contactId, contact), isNull(contactConsents.redactedAt)))
    .orderBy(asc(contactConsents.recordedAt), asc(contactConsents.id)).limit(limit), "consents", truncated))
    .map(({ id, ...row }) => ({ ...row, source: evidence.get(id)?.source ?? null, evidence: evidence.get(id)?.evidence ?? null }));
  const crmNotesRows = await bounded(tx.select({ body: crmNotes.body, createdAt: crmNotes.createdAt, editedAt: crmNotes.editedAt, archivedAt: crmNotes.archivedAt })
    .from(crmNotes).where(and(eq(crmNotes.tenantId, tenant), eq(crmNotes.contactId, contact))).orderBy(asc(crmNotes.createdAt), asc(crmNotes.id)).limit(limit), "crmNotes", truncated);
  const tasks = await bounded(tx.select({ title: crmTasks.title, body: crmTasks.body, status: crmTasks.status, priority: crmTasks.priority, dueAt: crmTasks.dueAt,
    completedAt: crmTasks.completedAt, archivedAt: crmTasks.archivedAt, createdAt: crmTasks.createdAt })
    .from(crmTasks).where(and(eq(crmTasks.tenantId, tenant), eq(crmTasks.contactId, contact))).orderBy(asc(crmTasks.createdAt), asc(crmTasks.id)).limit(limit), "tasks", truncated);
  const deals = await bounded(tx.select({ name: opportunities.name, stage: crmPipelineStages.name, amount: opportunities.amount, currency: opportunities.currency,
    expectedCloseDate: opportunities.expectedCloseDate, archivedAt: opportunities.archivedAt, createdAt: opportunities.createdAt })
    .from(opportunities).leftJoin(crmPipelineStages, and(eq(crmPipelineStages.tenantId, opportunities.tenantId), eq(crmPipelineStages.id, opportunities.stageId)))
    .where(and(eq(opportunities.tenantId, tenant), eq(opportunities.contactId, contact))).orderBy(asc(opportunities.createdAt), asc(opportunities.id)).limit(limit), "deals", truncated);
  const companyLinks = await bounded(tx.select({ company: companies.name, title: contactCompanyLinks.title, isPrimary: contactCompanyLinks.isPrimary,
    createdAt: contactCompanyLinks.createdAt }).from(contactCompanyLinks)
    .innerJoin(companies, and(eq(companies.tenantId, contactCompanyLinks.tenantId), eq(companies.id, contactCompanyLinks.companyId)))
    .where(and(eq(contactCompanyLinks.tenantId, tenant), eq(contactCompanyLinks.contactId, contact))).orderBy(asc(contactCompanyLinks.createdAt)).limit(limit), "companies", truncated);
  const definitions = await loadDefinitions(tx, tenant, "person");
  const { values, related } = await loadRecordValues(tx, tenant, "person", [contact], definitions);
  const sourceEvents = await bounded(tx.select({ kind: contactSourceEvents.kind, outcome: contactSourceEvents.outcome, occurredAt: contactSourceEvents.occurredAt,
    entryRoute: contactSourceEvents.entryRoute, revertedAt: contactSourceEvents.revertedAt }).from(contactSourceEvents)
    .where(and(eq(contactSourceEvents.tenantId, tenant), eq(contactSourceEvents.contactId, contact))).orderBy(asc(contactSourceEvents.occurredAt), asc(contactSourceEvents.id)).limit(limit), "sourceEvents", truncated);
  // One row per person (primary key), so no cap is needed.
  const [firstSource] = await tx.select({ kind: contactFirstSources.kind, firstSeenAt: contactFirstSources.firstSeenAt }).from(contactFirstSources)
    .where(and(eq(contactFirstSources.tenantId, tenant), eq(contactFirstSources.contactId, contact)));
  const forms = await bounded(tx.select({ form: contactFormSources.formTitle, occurredAt: contactFormSources.occurredAt }).from(contactFormSources)
    .where(and(eq(contactFormSources.tenantId, tenant), eq(contactFormSources.contactId, contact))).orderBy(asc(contactFormSources.occurredAt)).limit(limit), "forms", truncated);
  const followUps = await bounded(tx.select({ state: followUpCases.state, createdAt: followUpCases.createdAt, stateChangedAt: followUpCases.stateChangedAt })
    .from(followUpCases).where(and(eq(followUpCases.tenantId, tenant), eq(followUpCases.contactId, contact))).orderBy(asc(followUpCases.createdAt), asc(followUpCases.id)).limit(limit), "followUpCases", truncated);
  const subscriptions = await bounded(tx.select({ list: newsletterLists.name, state: newsletterSubscriptions.state, suppressed: newsletterSubscribers.suppressed,
    tags: newsletterSubscribers.tags, createdAt: newsletterSubscriptions.createdAt, updatedAt: newsletterSubscriptions.updatedAt })
    .from(newsletterSubscribers)
    .innerJoin(newsletterSubscriptions, and(eq(newsletterSubscriptions.tenantId, newsletterSubscribers.tenantId), eq(newsletterSubscriptions.subscriberId, newsletterSubscribers.id)))
    .innerJoin(newsletterLists, and(eq(newsletterLists.tenantId, newsletterSubscriptions.tenantId), eq(newsletterLists.id, newsletterSubscriptions.listId)))
    .where(and(eq(newsletterSubscribers.tenantId, tenant), eq(newsletterSubscribers.contactId, contact))).orderBy(asc(newsletterSubscriptions.createdAt)).limit(limit), "newsletterSubscriptions", truncated);
  const givingEntries = await bounded(personGivingEntries(tx, tenant, contact, undefined, limit), "givingEntries", truncated);
  const givingSchedules = await bounded(tx.select({
    amountCents: sql<string>`${givingRecurrences.amountCents}::text`, currency: givingRecurrences.currency,
    frequency: givingRecurrences.frequency, startsOn: givingRecurrences.startsOn, endsOn: givingRecurrences.endsOn,
  }).from(givingRecurrences).where(and(eq(givingRecurrences.tenantId, tenant), eq(givingRecurrences.contactId, contact)))
    .orderBy(asc(givingRecurrences.startsOn), asc(givingRecurrences.id)).limit(limit), "givingSchedules", truncated);
  const givingStatements = await bounded(tx.select({
    number: sql<string>`${givingReceiptNumbers.number}::text`, year: givingReceiptNumbers.year, currency: givingReceiptNumbers.currency,
  }).from(givingReceiptNumbers).where(and(eq(givingReceiptNumbers.tenantId, tenant), eq(givingReceiptNumbers.contactId, contact)))
    .orderBy(asc(givingReceiptNumbers.number)).limit(limit), "givingStatements", truncated);
  const [restriction] = await tx.select({ restrictedAt: crmContactRestrictions.restrictedAt }).from(crmContactRestrictions)
    .where(and(eq(crmContactRestrictions.tenantId, tenant), eq(crmContactRestrictions.contactId, contact)));
  return {
    person: { ...person, restrictedAt: restriction?.restrictedAt ?? null }, identifiers, consents, crmNotes: crmNotesRows, tasks, deals, companies: companyLinks,
    customFields: await bounded(Promise.resolve(customValues(definitions, values.get(contact) ?? {}, related)), "customFields", truncated),
    sources: { first: firstSource ?? null, events: sourceEvents, forms },
    followUpCases: followUps, newsletterSubscriptions: subscriptions, givingEntries, givingSchedules, givingStatements,
  };
}

/**
 * Staff-assisted access or portability answer for ONE person (policy pack §7, Art. 15 and 20): owner/admin only, and only through an open
 * rights request of kind access or portability whose requester is verified and which is linked to that person. Never a broad CRM export.
 * The result is for the privacy handler to review before anything is sent (runbook step 6); nothing is delivered from here. One audit row
 * records the request id and the row counts, never the person or any content.
 */
export async function exportContactForRequest(db: Database, user: string, workspace: string, requestId: string, now = new Date()) {
  const id = z.uuid().parse(requestId);
  return withTenant(db, user, z.uuid().parse(workspace), "connect:privacy", async (tx, tenant) => {
    const [request] = await tx.select().from(crmRightsRequests).where(and(eq(crmRightsRequests.tenantId, tenant), eq(crmRightsRequests.id, id))).for("share");
    if (!request) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    if (request.kind !== "access" && request.kind !== "portability") throw notReady("kind");
    if (request.verification !== "verified") throw notReady("verification");
    if (request.outcome) throw notReady("closed");
    if (!request.contactId) throw notReady("no_contact");
    const truncated: string[] = [];
    const data = await collect(tx, user, tenant, request.contactId, truncated);
    const counts = {
      identifiers: data.identifiers.length, consents: data.consents.length, crmNotes: data.crmNotes.length, tasks: data.tasks.length, deals: data.deals.length,
      companies: data.companies.length, customFields: data.customFields.length, sourceEvents: data.sources.events.length, forms: data.sources.forms.length,
      followUpCases: data.followUpCases.length, newsletterSubscriptions: data.newsletterSubscriptions.length,
      givingEntries: data.givingEntries.length, givingSchedules: data.givingSchedules.length, givingStatements: data.givingStatements.length,
    };
    await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: "privacy.rights_export", targetId: request.id,
      metadata: { type: request.kind, ...Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, String(value)])), truncated: String(truncated.length) } });
    return {
      format: "harvest-contact-data", version: 1, generatedAt: now.toISOString(), request: { id: request.id, type: request.kind, receivedAt: request.receivedAt, deadline: request.deadline },
      ...data,
      notes: { truncated, notIncluded: [...notIncluded] },
    };
  });
}

export const contactExportFileName = (now = new Date()) => `harvest-contact-data-${now.toISOString().slice(0, 10)}.json`;
