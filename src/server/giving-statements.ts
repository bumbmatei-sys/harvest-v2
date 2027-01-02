import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { contacts, givingLedgerEntries, givingRecurrences, givingStatementMappings, givingStatementRows } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { normalizeName } from "../lib/crm-input";
import { parseImportCsv } from "./crm-imports";
import { recordStatementGift } from "./fundraising";
import { giftAttribution, giftContact, requireGivingContactAccess, supporterName } from "./giving-history";
import { givingSchedule } from "./giving-recurrences";
import { loadLiveContact } from "./contacts";
import { mappedPayments, paymentFingerprint, readStatementUpload, statementCandidates, statementLayout, statementMapping, type StatementPayment } from "./giving-statement-csv";
import { CSV_MAX_ROWS } from "../lib/csv";
import { AccessError } from "./permissions";
import { chargeRateLimit, rateLimitResponse } from "./request-rate-limit";
import { withTenant } from "./tenancy";

const PAGE_SIZE = 100;
const UPLOADS_PER_HOUR = 12;
const missing = () => new AccessError(404, message("Errors.theRelatedRecordIsNotAvailable"));
const changed = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
const pending = () => gt(givingStatementRows.expiresAt, sql`statement_timestamp()`);
const source = givingStatementRows;

type StoredRow = typeof source.$inferSelect;
type PendingRow = StoredRow & { giftDate: string; amountCents: bigint; currency: string; fingerprint: string; expiresAt: Date; giftId: null };
const isPending = (row: StoredRow): row is PendingRow => row.expiresAt !== null;

async function lockStatementWrites(tx: Transaction, tenantId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`giving.statement:${tenantId}`}, 0))`);
}

/** A recorded statement identifies the payment even after a reversal. For older manual entries require an exact payment and reference match. */
async function recordedPayments(tx: Transaction, tenantId: string, payments: Array<StatementPayment & { fingerprint: string }>) {
  const found = new Map<string, string>();
  if (!payments.length) return found;
  const imported = await tx.select({ id: givingLedgerEntries.id, fingerprint: givingLedgerEntries.statementFingerprint })
    .from(givingLedgerEntries).where(and(eq(givingLedgerEntries.tenantId, tenantId), inArray(givingLedgerEntries.statementFingerprint, payments.map((row) => row.fingerprint))));
  for (const gift of imported) if (gift.fingerprint) found.set(gift.fingerprint, gift.id);
  const referenced = payments.filter((row) => row.reference && row.reference.length <= 120 && !found.has(row.fingerprint));
  if (!referenced.length) return found;
  const fingerprints = new Set(referenced.map((row) => row.fingerprint));
  const dates = [...new Set(referenced.map((row) => row.giftDate))];
  const references = [...new Set(referenced.map((row) => row.reference))];
  const { rows } = await tx.execute<StatementPayment & { id: string }>(sql`
    select g.id, g.gift_date::text as "giftDate", g.amount_cents::text as "amountCents", g.currency, g.reference,
      coalesce(c.name, ${supporterName}) as "counterpartyName"
    from public.giving_ledger_entries g
    ${giftAttribution}
    left join public.contacts c on (c.tenant_id, c.id) = (g.tenant_id, ${giftContact}) and c.erased_at is null
    where g.tenant_id = ${tenantId} and g.kind = 'gift' and g.statement_fingerprint is null
      and g.gift_date in (${sql.join(dates.map((date) => sql`${date}::date`), sql`, `)})
      and g.reference in (${sql.join(references.map((reference) => sql`${reference}`), sql`, `)})
      -- A gift taken back as a mistake is no payment and covers no line. A refunded one did arrive.
      and not exists (select 1 from public.giving_ledger_entries r where r.tenant_id = g.tenant_id and r.kind = 'reversal' and r.correction_of = g.id and r.reason <> 'refunded')
    order by g.confirmed_at desc, g.id
  `);
  // Identical gifts entered by hand cover identical lines one for one, each the first line that no import has covered yet.
  const wanted = new Map<string, Set<string>>();
  for (const { giftDate, amountCents, currency, reference, counterpartyName, fingerprint } of referenced) {
    const base = paymentFingerprint(tenantId, { giftDate, amountCents, currency, reference, counterpartyName });
    wanted.set(base, (wanted.get(base) ?? new Set()).add(fingerprint));
  }
  const alike = new Map<string, { lines: string[]; ids: string[] }>();
  for (const { id, ...payment } of rows) {
    const base = paymentFingerprint(tenantId, payment);
    let group = alike.get(base);
    if (!group) {
      // Only as far down as the file itself goes: up to the last of its lines of this payment.
      const left = new Set(wanted.get(base)), lines: string[] = [];
      for (let occurrence = 0; left.size && occurrence < CSV_MAX_ROWS; occurrence++) {
        const line = occurrence ? paymentFingerprint(tenantId, payment, occurrence) : base;
        lines.push(line); left.delete(line);
      }
      alike.set(base, group = { lines, ids: [] });
    }
    group.ids.push(id);
  }
  // Asked of the ledger, not of the lines at hand: a confirm brings only some of them.
  const all = [...alike.values()].flatMap((group) => group.lines);
  const covered = new Set(all.length ? (await tx.select({ fingerprint: givingLedgerEntries.statementFingerprint }).from(givingLedgerEntries)
    .where(and(eq(givingLedgerEntries.tenantId, tenantId), inArray(givingLedgerEntries.statementFingerprint, all)))).map((row) => row.fingerprint) : []);
  for (const { lines, ids } of alike.values()) {
    const open = lines.filter((line) => !covered.has(line));
    for (const [at, id] of ids.entries()) {
      const line = open[at];
      if (line && fingerprints.has(line) && !found.has(line)) found.set(line, id);
    }
  }
  return found;
}

export async function uploadGivingStatement(db: Database, user: string, workspace: string, request: Request) {
  const tenant = uuidInput.parse(workspace);
  // Charge before reading the body, in its own transaction so malformed uploads also consume capacity.
  const charge = await withTenant(db, user, tenant, "giving:record", (tx, tenantId) =>
    chargeRateLimit(tx, "giving-statement:", tenantId, UPLOADS_PER_HOUR, 3_600_000, Date.now(), true));
  if (charge.limited) return rateLimitResponse(charge.retryAfter);
  const { action, csv, mapping } = await readStatementUpload(request);
  const parsed = parseImportCsv(csv);
  const layout = statementLayout(parsed.headers);
  return withTenant(db, user, tenant, "giving:record", async (tx, tenantId) => {
    const [saved] = await tx.select({ mapping: givingStatementMappings.mapping }).from(givingStatementMappings)
      .where(and(eq(givingStatementMappings.tenantId, tenantId), eq(givingStatementMappings.layout, layout)));
    if (action === "inspect") return { headers: parsed.headers, mapping: saved?.mapping ?? null };
    const selected = statementMapping.safeParse(mapping ?? saved?.mapping);
    if (!selected.success || Object.values(selected.data).some((value) => typeof value === "number" && value >= parsed.headers.length)) {
      throw new AccessError(400, message("Errors.checkTheColumnMapping"));
    }
    const { payments, dropped } = mappedPayments(parsed.rows, selected.data);
    const candidates = statementCandidates(tenantId, payments);
    await lockStatementWrites(tx, tenantId);
    const recorded = await recordedPayments(tx, tenantId, candidates);
    await tx.delete(source).where(and(eq(source.tenantId, tenantId), lte(source.expiresAt, sql`statement_timestamp()`)));
    const fresh = candidates.filter((row) => !recorded.has(row.fingerprint));
    let staged = 0;
    for (let from = 0; from < fresh.length; from += 500) {
      const created = await tx.insert(source).values(fresh.slice(from, from + 500).map((row) => ({
        ...row, tenantId, amountCents: BigInt(row.amountCents), expiresAt: sql`transaction_timestamp() + interval '720 hours'`,
      }))).onConflictDoNothing().returning({ id: source.id });
      staged += created.length;
    }
    await tx.insert(givingStatementMappings).values({ tenantId, layout, mapping: selected.data }).onConflictDoUpdate({
      target: [givingStatementMappings.tenantId, givingStatementMappings.layout], set: { mapping: selected.data },
    });
    return { staged, dropped, duplicates: payments.length - staged };
  });
}

const match = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("recurring"), recurrenceId: z.uuid(), dueOn: z.iso.date() }),
  z.object({ kind: z.literal("person"), contactId: z.uuid() }),
  z.object({ kind: z.literal("new_gift") }),
  // Staff picked someone other than the suggestion: any live person in the ministry, or a recurring schedule of a live person.
  z.object({ kind: z.literal("choose_person"), contactId: z.uuid() }),
  z.object({ kind: z.literal("choose_recurring"), recurrenceId: z.uuid() }),
]);
type Match = z.output<typeof match>;
type Suggestion = Extract<Match, { kind: "recurring" | "person" | "new_gift" }> & { confidence: "high" | "medium" | "low"; name?: string; contactId?: string | null; supporterName?: string | null };
const noPerson = { kind: "new_gift", confidence: "low" } as const;

// Bank exports frequently omit diacritics and reverse given/family name order.
function comparableName(name: string) {
  return name.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu)?.sort().join(" ") ?? "";
}

async function getSuggestions(tx: Transaction, tenantId: string, rows: PendingRow[]): Promise<Suggestion[]> {
  const named = rows.filter((row) => row.counterpartyName && comparableName(row.counterpartyName));
  if (!named.length) return rows.map(() => noPerson);
  const through = named.map((row) => row.giftDate).sort().at(-1)!;
  const { schedules, occurrences } = await givingSchedule(tx, tenantId, through);
  const scheduleById = new Map(schedules.map((schedule) => [schedule.id, schedule]));
  const names = [...new Set(named.map((row) => normalizeName(row.counterpartyName!)))];
  const recurringContactIds = [...new Set(schedules.flatMap((schedule) => schedule.contactId ? [schedule.contactId] : []))];
  const people = await tx.select({ id: contacts.id, name: contacts.name, normalizedName: contacts.normalizedName }).from(contacts)
    .where(and(eq(contacts.tenantId, tenantId), isNull(contacts.erasedAt), or(inArray(contacts.normalizedName, names),
      recurringContactIds.length ? inArray(contacts.id, recurringContactIds) : undefined)));
  const byId = new Map(people.map((person) => [person.id, person.name]));
  const byName = Map.groupBy(people, (person) => person.normalizedName);
  const byAmount = Map.groupBy(occurrences.filter((due) => due.status !== "settled"), (due) => {
    const schedule = scheduleById.get(due.recurrenceId)!;
    return `${schedule.currency}:${schedule.amountCents}`;
  });
  return rows.map((row) => {
    if (!row.counterpartyName) return noPerson;
    const exact = normalizeName(row.counterpartyName);
    const comparable = comparableName(row.counterpartyName);
    // If more than one donor could match, only a unique strongest match is suggested. For one donor the schedule uses the oldest due first.
    const recurring = new Map<string, Suggestion>();
    for (const due of byAmount.get(`${row.currency}:${row.amountCents}`) ?? []) {
      if (row.giftDate < due.dueOn || row.giftDate > due.graceThrough) continue;
      const schedule = scheduleById.get(due.recurrenceId)!;
      const name = schedule.contactId ? byId.get(schedule.contactId) : schedule.supporterName;
      if (!name || !comparable || comparableName(name) !== comparable) continue;
      const key = schedule.contactId ?? normalizeName(name);
      if (!recurring.has(key)) recurring.set(key, { kind: "recurring", confidence: normalizeName(name) === exact ? "high" : "medium",
        recurrenceId: due.recurrenceId, dueOn: due.dueOn, name, contactId: schedule.contactId, supporterName: schedule.supporterName });
    }
    const candidates = [...recurring.values()];
    const top = candidates.filter((candidate) => candidate.confidence === "high");
    if (top.length === 1) return top[0];
    if (!top.length && candidates.length === 1) return candidates[0];
    const matches = byName.get(exact);
    if (matches?.length === 1) return { kind: "person", confidence: "medium", contactId: matches[0].id, name: matches[0].name };
    return noPerson;
  });
}

export function listGivingStatementRows(db: Database, user: string, workspace: string, pageNumber: unknown) {
  const page = z.coerce.number().int().min(1).max(10_000).parse(pageNumber ?? 1);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId) => {
    const rows = await tx.select().from(source).where(and(eq(source.tenantId, tenantId), pending()))
      .orderBy(asc(source.expiresAt), asc(source.id)).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
    const visible = rows.slice(0, PAGE_SIZE).filter(isPending);
    const suggestions = await getSuggestions(tx, tenantId, visible);
    const [waiting] = await tx.select({ total: sql<number>`count(*)::int` }).from(source).where(and(eq(source.tenantId, tenantId), pending()));
    return { page, hasMore: rows.length > PAGE_SIZE, total: waiting.total, rows: visible.map((row, i) => ({
      id: row.id, giftDate: row.giftDate, amountCents: row.amountCents.toString(), currency: row.currency, reference: row.reference,
      counterpartyName: row.counterpartyName, expiresAt: row.expiresAt.toISOString(), suggestion: suggestions[i],
    })) };
  });
}

const selection = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), rows: z.array(z.object({ id: z.uuid(), match }).strict()).min(1).max(PAGE_SIZE) }).strict(),
  z.object({ action: z.enum(["reject", "ignore"]), ids: z.array(z.uuid()).min(1).max(PAGE_SIZE) }).strict(),
]);

export function reviewGivingStatementRows(db: Database, user: string, workspace: string, data: unknown) {
  const input = selection.parse(data);
  const ids = input.action === "confirm" ? input.rows.map((row) => row.id) : input.ids;
  if (new Set(ids).size !== ids.length) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenantId, _role, access) => {
    // Picking a person needs the right to see people, like the gift form's person field.
    if (input.action === "confirm" && input.rows.some((row) => row.match.kind === "choose_person" || row.match.kind === "choose_recurring")) requireGivingContactAccess(access);
    await lockStatementWrites(tx, tenantId);
    const chosen = and(eq(source.tenantId, tenantId), inArray(source.id, ids));
    if (input.action !== "confirm") {
      const removed = await tx.delete(source).where(and(chosen, pending())).returning({ id: source.id });
      return { removed: removed.length };
    }
    const rows = await tx.select().from(source).where(and(chosen, pending()))
      .orderBy(asc(source.giftDate), asc(source.id)).for("update");
    // The update policy excludes confirmed rows. Read immutable gift links separately for retries.
    const previous = rows.length === ids.length ? [] : await tx.select({ id: source.id, giftId: source.giftId })
      .from(source).where(and(chosen, isNotNull(source.giftId)));
    const confirmedGifts = new Map(previous.flatMap(({ id, giftId }) => giftId ? [[id, giftId] as const] : []));
    const live = rows.filter(isPending);
    if (live.length + confirmedGifts.size !== ids.length) throw missing();
    const recorded = await recordedPayments(tx, tenantId, live.map((row) => ({ ...row, amountCents: row.amountCents.toString() })));
    const choices = new Map(input.rows.map((row) => [row.id, row.match]));
    const suggestionRows = live.filter((row) => {
      if (recorded.has(row.fingerprint)) return false;
      const kind = choices.get(row.id)!.kind;
      return kind === "person" || kind === "recurring";
    });
    const suggestionById = new Map<string, Suggestion>();
    if (suggestionRows.length) {
      const suggestions = await getSuggestions(tx, tenantId, suggestionRows);
      suggestionRows.forEach((row, i) => suggestionById.set(row.id, suggestions[i]));
    }
    const settled = new Set<string>();
    for (const row of live) {
      const chosenMatch = choices.get(row.id)!;
      const giftId = recorded.get(row.fingerprint) ?? await confirmPayment(tx, user, tenantId, row, chosenMatch, suggestionById.get(row.id), settled);
      const [confirmed] = await tx.update(source).set({ giftId, giftDate: null, amountCents: null, currency: null, reference: null, counterpartyName: null, fingerprint: null, expiresAt: null })
        .where(and(eq(source.tenantId, tenantId), eq(source.id, row.id))).returning({ id: source.id });
      if (!confirmed) throw missing();
      confirmedGifts.set(row.id, giftId);
    }
    return { confirmed: ids.map((id) => ({ id, giftId: confirmedGifts.get(id)! })) };
  });
}

async function confirmPayment(
  tx: Transaction, user: string, tenantId: string, row: PendingRow, chosen: Match, suggestion?: Suggestion, settled?: Set<string>,
) {
  let donor: { contactId?: string | null; supporterName?: string | null } = {};
  if (chosen.kind === "choose_person") {
    donor = { contactId: (await loadLiveContact(tx, tenantId, chosen.contactId, "share")).id };
  } else if (chosen.kind === "choose_recurring") {
    // A schedule of a live person in this ministry, in the payment's currency. Its gifts settle it by person, amount and currency.
    const [schedule] = await tx.select({ contactId: givingRecurrences.contactId, currency: givingRecurrences.currency }).from(givingRecurrences)
      .where(and(eq(givingRecurrences.tenantId, tenantId), eq(givingRecurrences.id, chosen.recurrenceId)));
    if (!schedule?.contactId) throw missing();
    if (schedule.currency !== row.currency) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: "currency" });
    donor = { contactId: (await loadLiveContact(tx, tenantId, schedule.contactId, "share")).id };
  } else if (chosen.kind !== "new_gift") {
    // The suggestion path: the choice must still be the system's suggestion.
    if (!suggestion) throw changed();
    if (chosen.kind === "person" && suggestion.contactId === chosen.contactId) donor = { contactId: chosen.contactId };
    else if (chosen.kind === "recurring" && suggestion.kind === "recurring" && suggestion.recurrenceId === chosen.recurrenceId && suggestion.dueOn === chosen.dueOn) {
      const occurrence = `${chosen.recurrenceId}:${chosen.dueOn}`;
      if (settled?.has(occurrence)) throw changed();
      settled?.add(occurrence);
      donor = { contactId: suggestion.contactId, supporterName: suggestion.supporterName };
    } else throw changed();
  }
  // The bank's description can include account details. Only the ledger fingerprint survives the review.
  const gift = await recordStatementGift(tx, user, tenantId, {
    confirmed: true, giftDate: row.giftDate, amountCents: row.amountCents.toString(), currency: row.currency, methodLabel: "Bank transfer", ...donor,
  }, row.id, row.fingerprint);
  return gift.id;
}
