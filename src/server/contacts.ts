import { message } from "../i18n/messages";
import { once } from "./once";
import { checkCapacity } from "./plans";
import { and, asc, count, desc, eq, exists, getTableColumns, gt, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database, Transaction } from "../db/client";
import { auditLogs, companies, contactCompanyLinks, contactConsents, contactIdentifiers, contactFormSources, contactSourceEvents, contacts } from "../db/schema";
import { contactInput, consentInput, uuidInput, type ContactInput, type ConsentInput } from "../lib/contact-input";
import { CRM_PAGE_SIZE, DUPLICATE_MIN_LENGTH, contactPatch, linkInput, linkPatch, newContactInput, type ContactPatch, type LinkInput, type LinkPatch, type NewContactInput } from "../lib/crm-input";
import { paramsToState } from "../lib/crm-fields";
import { compileFilter, compileSourceRules, identifierFilterHashes, invalidView, isSourceLock, likePattern, loadDefinitions, marketingEmailState, relatedFilterNames, resolveSourceReferences, resolveState, sortOrder } from "./crm-filters";
import { identifierSearch, insertIdentifiers as insertSealedIdentifiers, installOpenedIdentifiers, readIdentifiers, type OpenIdentifier } from "./crm-identifiers";
import { lookupHashes } from "./crm-contact-crypto";
import { loadRecordValues } from "./crm-fields";
import { recordActivity } from "./activity";
import { bulkKindsInput, contactKinds, type ContactKind } from "../lib/contact-kinds";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";
import { emitCrmEvent } from "./crm-events";
import { starredAmong, topPersonTags, type PersonTag } from "./crm-stars";
import { foldedLike } from "./search-fold";

const kinds = ["email", "phone", "social"] as const;
type Kind = typeof kinds[number];
export { likePattern } from "./crm-filters";
const contactMissing = () => new AccessError(404, message("Errors.thisContactIsNotAvailableInThisWorkspace"));
const companyMissing = () => new AccessError(404, message("Errors.thisCompanyIsNotAvailableInThisWorkspace"));
export const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });

export { marketingEmailState } from "./crm-filters";
export type { RawParams as ListParams } from "../lib/crm-fields";
type ListParams = import("../lib/crm-fields").RawParams;
/** One People list row as the page renders it. */
export type ListRow = typeof contacts.$inferSelect & {
  marketingEmail: "granted" | "withdrawn" | "none";
  identifiers: OpenIdentifier[];
  companies: { contactId: string; companyId: string; name: string; isPrimary: boolean; title: string | null }[];
  custom: Record<string, import("../lib/crm-fields").FieldValue>;
  sourceKinds?: (typeof contactSourceEvents.$inferSelect.kind)[];
  /** 0194: the caller has starred this person (per member). */
  starred: boolean;
  /** Columns a lens (the newsletter Audience) added through `ListExtension.columns`. */
  extra?: Record<string, unknown>;
};
/** A lens over the same People list: extra predicate and extra columns, never a second query path. */
export type ListExtension = { where?: (tx: Transaction, tenantId: string) => Promise<SQL | undefined>; columns?: (tenantId: string) => Record<string, SQL> };

/**
 * People list. The URL-style parameters are parsed, then validated against the
 * tenant's live field definitions; anything unknown rejects the whole view (400).
 * Every filter compiles to SQL; nothing is filtered on the client.
 */
export function listContacts(db: Database, userId: string, workspace: string, params: ListParams = {}, extension: ListExtension = {}) {
  const parsed = paramsToState("person", params);
  if (!parsed) throw invalidView();
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:read", async (tx, tenantId, _role, access) => {
    const definitions = await loadDefinitions(tx, tenantId, "person");
    const state = resolveState("person", parsed.state, definitions), page = parsed.page;
    const sourceAccess = can(access, "contacts:sources_read");
    // HC-06C: a source rule the caller may not use, or one naming a reference that is gone, shows
    // an empty locked list. It never falls back to the default view and never drops the rule.
    let sourceNames = new Map<string, string>();
    if (state.sources.length) {
      const locked = !sourceAccess ? "source_access" as const : await resolveSourceReferences(tx, tenantId, state.sources).then((names) => { sourceNames = names; return null; },
        (error: unknown) => { if (isSourceLock(error)) return "invalid_source" as const; throw error; });
      if (locked) return { rows: [] as ListRow[], tags: [] as PersonTag[], kindsPresent: [] as ContactKind[], total: 0, page, state, definitions: definitions.filter((field) => !field.archivedAt), related: {} as Record<string, string>, locked };
    }
    const marketing = marketingEmailState(tenantId);
    const { where: baseWhere, order } = await peopleQuery(tx, tenantId, state, definitions, sourceAccess);
    const lens = await extension.where?.(tx, tenantId), where = lens ? and(baseWhere, lens) : baseWhere;
    const extraColumns = extension.columns?.(tenantId) ?? {}, extraKeys = Object.keys(extraColumns);
    const [{ total }] = await tx.select({ total: count() }).from(contacts).where(where);
    const rows = await tx.select({ ...getTableColumns(contacts), marketingEmail: marketing, ...extraColumns }).from(contacts).where(where).orderBy(...order).limit(CRM_PAGE_SIZE).offset((page - 1) * CRM_PAGE_SIZE);
    const ids = rows.map((row) => row.id);
    const identifiers = await readIdentifiers(tx, { tenantId, userId }, "crm-view", ids);
    const links = ids.length ? await tx.select({ contactId: contactCompanyLinks.contactId, companyId: companies.id, name: companies.name, isPrimary: contactCompanyLinks.isPrimary, title: contactCompanyLinks.title })
      .from(contactCompanyLinks).innerJoin(companies, and(eq(companies.tenantId, contactCompanyLinks.tenantId), eq(companies.id, contactCompanyLinks.companyId)))
      .where(and(eq(contactCompanyLinks.tenantId, tenantId), inArray(contactCompanyLinks.contactId, ids)))
      .orderBy(desc(contactCompanyLinks.isPrimary), asc(contactCompanyLinks.createdAt), asc(companies.id)) : [];
    const active = definitions.filter((field) => !field.archivedAt);
    const { values, related } = await loadRecordValues(tx, tenantId, "person", ids, active);
    const sourceKinds = sourceAccess && ids.length ? await tx.selectDistinct({contactId: contactSourceEvents.contactId, kind: contactSourceEvents.kind}).from(contactSourceEvents)
      .where(and(eq(contactSourceEvents.tenantId, tenantId), inArray(contactSourceEvents.contactId, ids), isNull(contactSourceEvents.revertedAt))) : [];
    // The form tag outlives the response, so an expired response still shows the form as the source.
    if (sourceAccess && ids.length) for (const tag of await tx.selectDistinct({ contactId: contactFormSources.contactId }).from(contactFormSources)
      .where(and(eq(contactFormSources.tenantId, tenantId), inArray(contactFormSources.contactId, ids)))) sourceKinds.push({ contactId: tag.contactId, kind: "form" });
    const stars = await starredAmong(tx, tenantId, userId, ids);
    const tags = await topPersonTags(tx, tenantId, active);
    const filterNames = await relatedFilterNames(tx, tenantId, "person", state.filters, definitions);
    // A People chip for a kind shows only when somebody has that kind (the filter itself always offers all three).
    const held = await tx.execute(sql`select distinct unnest(${contacts.kinds}) as kind from ${contacts} where ${contacts.tenantId} = ${tenantId} and ${contacts.erasedAt} is null`);
    const kindsPresent = contactKinds.filter((kind) => held.rows.some((row) => row.kind === kind));
    const listRows: ListRow[] = rows.map(({ ...row }) => ({ ...(extraKeys.length ? { extra: Object.fromEntries(extraKeys.map((key) => [key, (row as Record<string, unknown>)[key]])) } : {}), ...row, identifiers: identifiers.filter((item) => item.contactId === row.id), companies: links.filter((link) => link.contactId === row.id), custom: values.get(row.id) ?? {}, starred: stars.has(row.id), ...(sourceAccess ? { sourceKinds: sourceKinds.filter(event => event.contactId === row.id).map(event => event.kind) } : {}) }));
    return { rows: listRows, tags, kindsPresent, total, page, state, definitions: active, related: Object.fromEntries([...related, ...filterNames, ...sourceNames]) as Record<string, string>, locked: null as "source_access" | "invalid_source" | null };
  });
}

/**
 * Name-only People search for trusted server callers that apply their own display policy
 * (the model-facing CRM profile). Returns at most `cap` rows in list order, plus whether more
 * matched, so the caller can filter and page in memory without letting hidden rows affect counts.
 */
export function searchContactsByName(db: Database, userId: string, workspace: string, q: string, cap: number) {
  const parsed = paramsToState("person", { q });
  if (!parsed) throw invalidView();
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:read", async (tx, tenantId, _role, access) => {
    const definitions = await loadDefinitions(tx, tenantId, "person");
    const state = resolveState("person", parsed.state, definitions);
    const { where, order } = await peopleQuery(tx, tenantId, state, definitions, can(access, "contacts:sources_read"), true);
    const rows = await tx.select({ id: contacts.id, name: contacts.name }).from(contacts).where(where).orderBy(...order).limit(cap + 1);
    const page = rows.slice(0, cap), ids = page.map((row) => row.id);
    const primaries = ids.length ? await tx.select({ contactId: contactCompanyLinks.contactId, companyId: contactCompanyLinks.companyId }).from(contactCompanyLinks)
      .where(and(eq(contactCompanyLinks.tenantId, tenantId), inArray(contactCompanyLinks.contactId, ids), eq(contactCompanyLinks.isPrimary, true))) : [];
    return {
      rows: page.map((row) => ({ ...row, companies: primaries.filter((link) => link.contactId === row.id).map((link) => ({ companyId: link.companyId, isPrimary: true })) })),
      truncated: rows.length > cap,
    };
  });
}

/**
 * The People list predicate and order. The CSV export (CRM-06) calls this same function, so
 * a list and its export always select the same people (v1 lesson: filters and exports agree).
 */
export async function peopleQuery(tx: Transaction, tenantId: string, state: ReturnType<typeof resolveState>, definitions: Awaited<ReturnType<typeof loadDefinitions>>, sourceAccess: boolean, searchByNameOnly = false) {
  const pattern = likePattern(state.q);
  // HC-DEC5: contact details are found by fingerprint only (whole value, email domain or last four phone digits).
  const hashes = await identifierFilterHashes(tenantId, state.filters);
  const where = and(eq(contacts.tenantId, tenantId), isNull(contacts.erasedAt),
    state.q ? or(foldedLike(contacts.name, pattern),
      searchByNameOnly ? undefined : await identifierSearch(tenantId, sql.raw("contacts.id"), state.q),
      searchByNameOnly ? undefined : exists(tx.select({ one: sql`1` }).from(contactCompanyLinks).innerJoin(companies, and(eq(companies.tenantId, contactCompanyLinks.tenantId), eq(companies.id, contactCompanyLinks.companyId)))
        .where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, contacts.id), foldedLike(companies.name, pattern))))) : undefined,
    ...state.filters.map((filter) => compileFilter(tenantId, "person", filter, definitions, hashes)),
    compileSourceRules(tenantId, state.sources, sourceAccess));
  const order = sortOrder("person", state.sort, tenantId, definitions, { name: sql.raw("contacts.normalized_name"), created: sql.raw("contacts.created_at"), updated: sql.raw("contacts.updated_at") }, sql.raw("contacts.id"));
  return { where, order };
}

export async function loadLiveContact(tx: Transaction, tenantId: string, id: string, lock?: "update" | "share") {
  const query = tx.select().from(contacts).where(and(eq(contacts.tenantId, tenantId), eq(contacts.id, id), isNull(contacts.erasedAt)));
  const [row] = lock ? await query.for(lock) : await query;
  if (!row) throw contactMissing();
  return row;
}

const { source: consentSource, evidence: consentEvidence, ...consentColumns } = getTableColumns(contactConsents);
void consentSource;
void consentEvidence;

const hiddenConsentEvidence = { source: null, evidence: null };

export function getContact(db: Database, userId: string, workspace: string, contact: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:read", async (tx, tenantId, _role, access) => {
    const id = uuidInput.parse(contact);
    const row = await loadLiveContact(tx, tenantId, id);
    const identifiers = await readIdentifiers(tx, { tenantId, userId }, "crm-view", [id]);
    const grants = alias(contactConsents, "later_grants");
    // Compare in PostgreSQL so strict ordering retains sub-millisecond precision.
    const events = await tx.select({
      event: consentColumns,
      outstandingWithdrawal: sql<boolean>`${and(eq(contactConsents.status, "withdrawn"), notExists(
        tx.select({ one: sql`1` }).from(grants).where(and(
          eq(grants.tenantId, contactConsents.tenantId), eq(grants.contactId, contactConsents.contactId),
          eq(grants.channel, contactConsents.channel), eq(grants.purpose, contactConsents.purpose),
          eq(grants.status, "granted"), isNull(grants.redactedAt), gt(grants.recordedAt, contactConsents.recordedAt), gt(grants.occurredAt, contactConsents.occurredAt),
        )),
      ))}`,
    }).from(contactConsents).where(and(eq(contactConsents.tenantId, tenantId), eq(contactConsents.contactId, id)))
      .orderBy(desc(contactConsents.recordedAt), desc(contactConsents.occurredAt), desc(contactConsents.id));
    const evidence = can(access, "contacts:consent_evidence")
      ? await tx.execute<{ id: string; source: string | null; evidence: string | null }>(sql`select * from public.crm_consent_evidence(${tenantId}::uuid, ${id}::uuid)`)
      : { rows: [] };
    const evidenceById = new Map(evidence.rows.map(({ id, ...details }) => [id, details]));
    const withEvidence = (event: typeof events[number]["event"]) => ({ ...event, ...(evidenceById.get(event.id) ?? hiddenConsentEvidence) });
    const consents = events.map(({ event }) => withEvidence(event));
    // Any unsuperseded unsubscribe wins over grants and unknowns for its scope.
    const effective = new Map<string, typeof events[number]>();
    for (const entry of events) {
      if (entry.event.redactedAt || !entry.event.channel) continue;
      const key = `${entry.event.channel}:${entry.event.purpose}`;
      const previous = effective.get(key);
      if (!previous || (!previous.outstandingWithdrawal && entry.outstandingWithdrawal)) effective.set(key, entry);
    }
    const effectiveConsents = [...effective.values()].map(({ event }) => withEvidence(event));
    const companyLinks = await tx.select({ companyId: companies.id, name: companies.name, domain: companies.domain, title: contactCompanyLinks.title, isPrimary: contactCompanyLinks.isPrimary, linkedAt: contactCompanyLinks.createdAt })
      .from(contactCompanyLinks).innerJoin(companies, and(eq(companies.tenantId, contactCompanyLinks.tenantId), eq(companies.id, contactCompanyLinks.companyId)))
      .where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id)))
      .orderBy(desc(contactCompanyLinks.isPrimary), asc(contactCompanyLinks.createdAt), asc(companies.id));
    // Suggestions only: same display name never implies the same person.
    const possibleDuplicates = row.normalizedName.length >= DUPLICATE_MIN_LENGTH ? await tx.select({ id: contacts.id, name: contacts.name, createdAt: contacts.createdAt }).from(contacts)
      .where(and(eq(contacts.tenantId, tenantId), isNull(contacts.erasedAt), sql`public.search_fold(${contacts.normalizedName}) = public.search_fold(${row.normalizedName})`, ne(contacts.id, id)))
      .orderBy(asc(contacts.createdAt), asc(contacts.id)).limit(5) : [];
    const sourceHistory = can(access, "contacts:sources_read") ? await tx.select({ id: contactSourceEvents.id, kind: contactSourceEvents.kind, outcome: contactSourceEvents.outcome, sourceLabel: sql<string|null>`case when ${contactSourceEvents.kind} = 'form' then (
      select p.definition->>'title' from crm_form_responses r join crm_form_publications p
        on (p.tenant_id, p.form_id, p.version_id) = (r.tenant_id, r.form_id, r.version_id)
      where r.tenant_id = ${tenantId} and r.id = contact_source_events.crm_form_response_id
    ) when ${contactSourceEvents.kind} = 'ad_lead' then nullif(concat_ws(' · ', (select name from ads_lead_forms l where l.tenant_id = ${tenantId} and l.id = contact_source_events.ad_form_id), contact_source_events.ad_campaign_ref), '')
    else public.contact_connect_source_label(${tenantId}::uuid,${contactSourceEvents.id}) end`, entryRoute: contactSourceEvents.entryRoute, adNetwork: contactSourceEvents.adNetwork, occurredAt: contactSourceEvents.occurredAt, revertedAt: contactSourceEvents.revertedAt }).from(contactSourceEvents)
      .where(and(eq(contactSourceEvents.tenantId, tenantId), eq(contactSourceEvents.contactId, id))).orderBy(desc(contactSourceEvents.occurredAt), desc(contactSourceEvents.id)).limit(51) : undefined;
    return { ...row, identifiers, consents, effectiveConsents, companies: companyLinks, possibleDuplicates, ...(sourceHistory ? {sourceHistory: sourceHistory.slice(0,50), sourceHistoryHasMore: sourceHistory.length > 50} : {}) };
  });
}

async function insertIdentifiers(tx: Transaction, tenantId: string, contactId: string, input: Partial<Record<Kind, string>>) {
  await insertSealedIdentifiers(tx, tenantId, contactId, Object.fromEntries(kinds.filter((kind) => input[kind]).map((kind) => [kind, input[kind]!])));
}
export function pgCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return pgCode(error.cause);
}
function pgConstraint(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return;
  if ("constraint" in error && typeof error.constraint === "string") return error.constraint;
  if ("cause" in error) return pgConstraint(error.cause);
}
async function identityConflict<T>(operation: () => Promise<T>) {
  try { return await operation(); }
  catch (error) {
    if (pgCode(error) === "23505" && pgConstraint(error) === "contact_company_links_tenant_id_contact_id_company_id_pk") throw new AccessError(409, message("Errors.thisPersonIsAlreadyLinkedToThatCompany"));
    if (pgCode(error) === "23505") throw new AccessError(409, message("Errors.anIdentifierAlreadyBelongsToAContactIn"));
    throw error;
  }
}
async function requireCompany(tx: Transaction, tenantId: string, companyId: string) {
  const [company] = await tx.select({ id: companies.id }).from(companies).where(and(eq(companies.tenantId, tenantId), eq(companies.id, companyId))).for("share");
  if (!company) throw companyMissing();
}

export function createContact(db: Database, userId: string, workspace: string, data: ContactInput | NewContactInput, key?: unknown) {
  const { companyId, title, kinds: chosen, ...rest } = newContactInput.parse(data);
  const input = contactInput.parse(rest);
  return identityConflict(() => withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", (tx, tenantId) => once(tx, { tenantId, userId, kind: "crm.contact", key, input: { ...input, companyId, title, kinds: chosen } }, async () => {
    if (companyId) await requireCompany(tx, tenantId, companyId);
    await checkCapacity(tx, tenantId, "contacts", 1);
    const [row] = await tx.insert(contacts).values({ tenantId, name: input.name, notes: input.notes, kinds: chosen }).returning();
    await insertIdentifiers(tx, tenantId, row.id, input);
    await recordActivity(tx, { tenantId, actorId: userId, action: "contact.create", targetId: row.id });
    await recordKinds(tx, tenantId, userId, row.id, [], chosen);
    if (companyId) {
      await tx.insert(contactCompanyLinks).values({ tenantId, contactId: row.id, companyId, title, isPrimary: true, createdBy: userId });
      await recordActivity(tx, { tenantId, actorId: userId, action: "contact.company_link", targetId: row.id, metadata: { companyId } });
    }
    return row;
  })));
}
/** Full replacement used by the original contact form contract. */
export function updateContact(db: Database, userId: string, workspace: string, contact: string, data: ContactInput) {
  const input = contactInput.parse(data), id = uuidInput.parse(contact);
  return identityConflict(() => withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", async (tx, tenantId) => {
    const [row] = await tx.update(contacts).set({ name: input.name, notes: input.notes, updatedAt: new Date(), version: sql`${contacts.version} + 1` }).where(and(eq(contacts.tenantId, tenantId), eq(contacts.id, id), isNull(contacts.erasedAt))).returning();
    if (!row) throw contactMissing();
    await tx.delete(contactIdentifiers).where(and(eq(contactIdentifiers.tenantId, tenantId), eq(contactIdentifiers.contactId, id)));
    await insertIdentifiers(tx, tenantId, id, input);
    await recordActivity(tx, { tenantId, actorId: userId, action: "contact.update", targetId: id });
    return row;
  }));
}
/**
 * Inline edits: only supplied fields change, guarded by the version the editor saw.
 * An empty identifier removes it. The audit records changed field names, never values.
 */
export function patchContact(db: Database, userId: string, workspace: string, contact: string, data: ContactPatch) {
  const { version, ...input } = contactPatch.parse(data), id = uuidInput.parse(contact);
  return identityConflict(() => withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", async (tx, tenantId) => {
    const current = await loadLiveContact(tx, tenantId, id, "update");
    if (current.version !== version) throw stale();
    const existing = await tx.select({ kind: contactIdentifiers.kind, lookupHash: contactIdentifiers.lookupHash }).from(contactIdentifiers).where(and(eq(contactIdentifiers.tenantId, tenantId), eq(contactIdentifiers.contactId, id)));
    const changed: string[] = [];
    if (input.name !== undefined && input.name !== current.name) changed.push("name");
    if (input.notes !== undefined && input.notes !== current.notes) changed.push("notes");
    // Compared by fingerprint, so an edit is recognised without opening the stored value.
    const kindsChanged: Kind[] = [];
    for (const kind of kinds) {
      const next = input[kind];
      if (next === undefined) continue;
      const stored = existing.find((row) => row.kind === kind);
      if (!next ? Boolean(stored) : !stored || !(await lookupHashes(tenantId, kind, next)).includes(stored.lookupHash)) kindsChanged.push(kind);
    }
    changed.push(...kindsChanged);
    const nextKinds = input.kinds !== undefined && input.kinds.join() !== current.kinds.join() ? input.kinds : undefined;
    if (!changed.length && !nextKinds) return current;
    if (kindsChanged.length) {
      await tx.delete(contactIdentifiers).where(and(eq(contactIdentifiers.tenantId, tenantId), eq(contactIdentifiers.contactId, id), inArray(contactIdentifiers.kind, kindsChanged)));
      await insertIdentifiers(tx, tenantId, id, Object.fromEntries(kindsChanged.map((kind) => [kind, input[kind]])));
    }
    const [row] = await tx.update(contacts).set({ ...(input.name !== undefined ? { name: input.name } : {}), ...(input.notes !== undefined ? { notes: input.notes } : {}), ...(nextKinds ? { kinds: nextKinds } : {}), updatedAt: new Date(), version: sql`${contacts.version} + 1` })
      .where(and(eq(contacts.tenantId, tenantId), eq(contacts.id, id), eq(contacts.version, version))).returning();
    if (!row) throw stale();
    // A change of kind has its own history line.
    if (changed.length) await recordActivity(tx, { tenantId, actorId: userId, action: "contact.update", targetId: id, metadata: { fields: changed.join(",") } });
    if (nextKinds) await recordKinds(tx, tenantId, userId, id, current.kinds, nextKinds);
    return row;
  }));
}

/** The history line of a change of kind: which were added and removed, nothing else. */
async function recordKinds(tx: Transaction, tenantId: string, userId: string, contactId: string, before: readonly ContactKind[], after: readonly ContactKind[]) {
  const added = after.filter((kind) => !before.includes(kind)), removed = before.filter((kind) => !after.includes(kind));
  if (added.length || removed.length) await recordActivity(tx, { tenantId, actorId: userId, action: "contact.kinds_update", targetId: contactId, metadata: { added: added.join(","), removed: removed.join(",") } });
}

/** Adds or removes kinds for people chosen in the list. Only this ministry's live people are touched; `ids` are those that differ now (for Undo). */
export function setContactKinds(db: Database, userId: string, workspace: string, data: unknown) {
  const parsed = bulkKindsInput.safeParse(data);
  if (!parsed.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  const { ids, add, remove } = parsed.data;
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", async (tx, tenantId) => {
    // Locked in id order, so two bulk changes of the same people cannot deadlock.
    const rows = await tx.select({ id: contacts.id, kinds: contacts.kinds }).from(contacts)
      .where(and(eq(contacts.tenantId, tenantId), inArray(contacts.id, ids), isNull(contacts.erasedAt))).orderBy(asc(contacts.id)).for("update");
    const changed: string[] = [];
    for (const row of rows) {
      const next = contactKinds.filter((kind) => (row.kinds.includes(kind) || add.includes(kind)) && !remove.includes(kind));
      if (next.join() === row.kinds.join()) continue;
      await tx.update(contacts).set({ kinds: next, updatedAt: new Date(), version: sql`${contacts.version} + 1` }).where(and(eq(contacts.tenantId, tenantId), eq(contacts.id, row.id)));
      await recordKinds(tx, tenantId, userId, row.id, row.kinds, next);
      changed.push(row.id);
    }
    return { changed: changed.length, ids: changed };
  });
}

export function linkCompany(db: Database, userId: string, workspace: string, contact: string, data: LinkInput) {
  const input = linkInput.parse(data), id = uuidInput.parse(contact);
  return identityConflict(() => withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", async (tx, tenantId) => {
    await loadLiveContact(tx, tenantId, id, "update");
    await requireCompany(tx, tenantId, input.companyId);
    const links = await tx.select({ companyId: contactCompanyLinks.companyId }).from(contactCompanyLinks).where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id)));
    if (links.some((link) => link.companyId === input.companyId)) throw new AccessError(409, message("Errors.thisPersonIsAlreadyLinkedToThatCompany"));
    // The first company becomes primary, matching a single-company CRM by default.
    const isPrimary = input.isPrimary || links.length === 0;
    if (isPrimary) await tx.update(contactCompanyLinks).set({ isPrimary: false }).where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id), eq(contactCompanyLinks.isPrimary, true)));
    const [row] = await tx.insert(contactCompanyLinks).values({ tenantId, contactId: id, companyId: input.companyId, title: input.title, isPrimary, createdBy: userId }).returning();
    await recordActivity(tx, { tenantId, actorId: userId, action: "contact.company_link", targetId: id, metadata: { companyId: input.companyId } });
    return row;
  }));
}
export function updateCompanyLink(db: Database, userId: string, workspace: string, contact: string, company: string, data: LinkPatch) {
  const input = linkPatch.parse(data), id = uuidInput.parse(contact), companyId = uuidInput.parse(company);
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", async (tx, tenantId) => {
    await loadLiveContact(tx, tenantId, id, "update");
    const match = and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id), eq(contactCompanyLinks.companyId, companyId));
    const [current] = await tx.select().from(contactCompanyLinks).where(match);
    if (!current) throw new AccessError(404, message("Errors.thisCompanyLinkIsNotAvailable"));
    if (input.isPrimary && !current.isPrimary) await tx.update(contactCompanyLinks).set({ isPrimary: false }).where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id), eq(contactCompanyLinks.isPrimary, true)));
    const [row] = await tx.update(contactCompanyLinks).set({ ...(input.title !== undefined ? { title: input.title } : {}), ...(input.isPrimary ? { isPrimary: true } : {}) }).where(match).returning();
    const fields = [input.title !== undefined && input.title !== current.title ? "title" : "", input.isPrimary && !current.isPrimary ? "primary" : ""].filter(Boolean);
    if (fields.length) await recordActivity(tx, { tenantId, actorId: userId, action: "contact.company_link_update", targetId: id, metadata: { companyId, fields: fields.join(",") } });
    return row;
  });
}
export function unlinkCompany(db: Database, userId: string, workspace: string, contact: string, company: string) {
  const id = uuidInput.parse(contact), companyId = uuidInput.parse(company);
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:write", async (tx, tenantId) => {
    await loadLiveContact(tx, tenantId, id, "update");
    const [removed] = await tx.delete(contactCompanyLinks).where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id), eq(contactCompanyLinks.companyId, companyId))).returning();
    if (!removed) throw new AccessError(404, message("Errors.thisCompanyLinkIsNotAvailable"));
    if (removed.isPrimary) {
      const [next] = await tx.select({ companyId: contactCompanyLinks.companyId }).from(contactCompanyLinks).where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id)))
        .orderBy(asc(contactCompanyLinks.createdAt), asc(contactCompanyLinks.companyId)).limit(1);
      if (next) await tx.update(contactCompanyLinks).set({ isPrimary: true }).where(and(eq(contactCompanyLinks.tenantId, tenantId), eq(contactCompanyLinks.contactId, id), eq(contactCompanyLinks.companyId, next.companyId)));
    }
    await recordActivity(tx, { tenantId, actorId: userId, action: "contact.company_unlink", targetId: id, metadata: { companyId } });
    return { unlinked: true };
  });
}

export function recordConsent(db: Database, userId: string, workspace: string, contact: string, data: ConsentInput) {
  const input = consentInput.parse(data), id = uuidInput.parse(contact);
  // HC-DEC1b: attesting a grant (or 'unknown') on a person's behalf is owner/admin only. Recording a withdrawal is open to every non-viewer member
  // (it can only narrow what we may send). UNAPPROVED engineering defaults, legal review pending. The permission depends only on the validated status.
  const permission = input.status === "withdrawn" ? "contacts:record_withdrawal" : "contacts:attest_consent";
  return withTenant(db, userId, uuidInput.parse(workspace), permission, async (tx, tenantId, _role, access) => {
    const [parent] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.tenantId, tenantId), eq(contacts.id, id), isNull(contacts.erasedAt))).for("share");
    if (!parent) throw contactMissing();
    const [consent] = await tx.insert(contactConsents).values({ ...input, tenantId, contactId: id, recordedBy: userId, occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date() }).returning(consentColumns);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "contact.consent_record", targetId: id, 
      // Ids and categories only: never the source or evidence text, and never contact details.
      metadata: { consentId: consent.id, purpose: input.purpose, channel: input.channel, status: input.status, attested: "staff" } });
    // Purpose, channel and status only: the source and evidence stay in the consent ledger.
    await emitCrmEvent(tx, tenantId, "crm.person.consent_recorded", `crm:consent:${consent.id}`, { tenantId, actorId: userId, contactId: id, consentId: consent.id, purpose: input.purpose, channel: input.channel, status: input.status });
    return { ...consent, ...(can(access, "contacts:consent_evidence")
      ? { source: input.source, evidence: input.evidence }
      : hiddenConsentEvidence) };
  });
}

// Authentication and membership are checked again inside the fixed SQL erasure path.
// No caller-controlled flag grants permission to mutate the consent ledger.
export function eraseContact(db: Database, userId: string, workspace: string, contact: string) {
  const id = uuidInput.parse(contact);
  return withTenant(db, userId, uuidInput.parse(workspace), "contacts:erase", async (tx, tenantId) => {
    // The erasure scrub matches the person's details in import rows and association text, so it gets them opened (audited).
    await installOpenedIdentifiers(tx, { tenantId, userId }, "crm-erasure", [id]);
    const result = await tx.execute(sql`select public.erase_contact(${tenantId}::uuid, ${id}::uuid) as erased`);
    if (!result.rows[0]?.erased) throw contactMissing();
    return { erased: true };
  });
}
