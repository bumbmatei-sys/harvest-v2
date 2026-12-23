import { sql } from "drizzle-orm";
import { z } from "zod";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { CSV_BOM, CSV_MAX_ROWS, csvLine } from "../lib/csv";
import { centsText } from "../lib/fundraising";
import { can } from "../lib/permissions";
import { readIdentifiers } from "./crm-identifiers";
import { giftAttribution, giftContact, giftDonorSearch, requireGivingContactAccess, supporterName } from "./giving-history";
import { filteredLedger, matches } from "./ministry-ledger";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

// Gift files for owners and admins: the Gifts list as filtered on screen, and one row per donor for a year. A gift without a name stays anonymous, as on
// screen. Cells are formula-safe (csvLine), every download is audited, and e-mail addresses are opened for the file under the export purpose.

const giftsInput = z.object({ q: z.string().trim().max(100).default(""), sort: z.enum(["recent"]).optional() }).strict();
const yearInput = z.object({ year: z.string().regex(/^(19|20)\d{2}$/).transform(Number) }).strict();

const asDonorReader = <T>(db: Database, user: string, workspace: string, run: (tx: Transaction, tenant: string) => Promise<T>) =>
  withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenant, _role, access) => {
    if (!can(access, "giving:read_donors")) throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    requireGivingContactAccess(access);
    return run(tx, tenant);
  });

type Gift = { id: string; kind: "gift" | "reversal"; date: string; currency: string; amountCents: string; method: string | null; reference: string | null;
  project: string | null; fundraiser: string | null; correctionOf: string | null; contactId: string | null; donor: string | null; reversed: boolean; reason: string | null };

/** The gift entries named by `ids` (a subquery over the ledger's income rows), with their donor and readable names, newest first; `recent` orders by when they were recorded, as the phone's Recent view does. */
function gifts(tx: Transaction, tenant: string, ids: ReturnType<typeof sql>, recent = false) {
  return tx.execute<Gift>(sql`
    select g.id, g.kind, g.gift_date::text as date, g.currency, g.amount_cents::text as "amountCents",
      coalesce(g.method_label, original.method_label) as method, coalesce(g.reference, original.reference) as reference,
      project.name as project, f.title as fundraiser, g.correction_of as "correctionOf", c.id as "contactId", coalesce(c.name, ${supporterName}) as donor,
      reversal.id is not null as reversed,
      case when coalesce(g.reason, reversal.reason) = 'refunded' then 'refunded' when g.correction_of is not null or reversal.id is not null then 'corrected' end as reason
    from public.giving_ledger_entries g
    ${giftAttribution}
    left join public.fundraising_campaigns f on f.tenant_id = g.tenant_id and f.id = g.fundraising_id
    left join public.campaigns project on project.tenant_id = g.tenant_id and project.id = coalesce(g.campaign_id, f.campaign_id)
    left join public.giving_ledger_entries original on g.kind = 'reversal' and original.tenant_id = g.tenant_id and original.id = g.correction_of
    left join public.giving_ledger_entries reversal on reversal.kind = 'reversal' and reversal.tenant_id = g.tenant_id and reversal.correction_of = g.id
    left join public.contacts c on c.tenant_id = g.tenant_id and c.id = ${giftContact} and c.erased_at is null
    where g.tenant_id = ${tenant} and g.id in (${ids})
    order by ${recent ? sql`g.confirmed_at desc` : sql`g.gift_date desc`}, g.id
    limit ${CSV_MAX_ROWS + 1}
  `);
}

async function emails(tx: Transaction, tenant: string, user: string, rows: Gift[]) {
  const people = [...new Set(rows.map((row) => row.contactId).filter((id): id is string => id !== null))];
  const opened = await readIdentifiers(tx, { tenantId: tenant, userId: user }, "crm-export", people, ["email"]);
  return new Map(opened.map((row) => [row.contactId, row.value]));
}

const tooMany = () => new AccessError(413, message("Errors.exportFilterLimit", { max: CSV_MAX_ROWS }));
const donorName = (row: Gift) => row.donor?.trim() || message("Exports.giving.anonymous");
const column = (key: "date" | "donor" | "email" | "amount" | "currency" | "method" | "reference" | "project" | "fundraiser" | "receipt" | "state" | "gifts") =>
  message(`Exports.giving.columns.${key}`);

export function exportGifts(db: Database, user: string, workspace: string, raw: unknown) {
  return asDonorReader(db, user, workspace, async (tx, tenant) => {
    const { q, sort } = giftsInput.parse(raw);
    // The same rows the Gifts screen lists: the ledger's income, narrowed by its own search.
    const donor = q ? await giftDonorSearch(tenant, q) : undefined;
    const { rows } = await gifts(tx, tenant, sql`select id from (${filteredLedger(tenant, { type: "income" })}) listed ${q ? sql`where ${matches(tenant, q, true, donor)}` : sql.empty()}`, sort === "recent");
    if (rows.length > CSV_MAX_ROWS) throw tooMany();
    const addresses = await emails(tx, tenant, user, rows);
    const receipts = new Map((await tx.execute<{ id: string; number: string }>(sql`select entry_id::text as id, number::text as number from public.giving_receipt_numbers where tenant_id = ${tenant} and entry_id is not null`)).rows
      .map((row) => [row.id, row.number]));
    const state = (row: Gift) => row.kind === "reversal" ? message("Ledger.kinds.reversal")
      : row.reversed ? message(row.reason === "refunded" ? "Exports.giving.refunded" : "Exports.giving.corrected") : message("ManualGiving.states.recorded");
    const body = CSV_BOM + csvLine((["date", "donor", "email", "amount", "currency", "method", "reference", "project", "fundraiser", "receipt", "state"] as const).map(column))
      + rows.map((row) => csvLine([row.date, donorName(row), row.contactId ? addresses.get(row.contactId) ?? "" : "", centsText(row.amountCents), row.currency,
        row.method, row.reference, row.project, row.fundraiser, receipts.get(row.id) ?? "", state(row)])).join("");
    await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: "giving.gifts.export", metadata: { rows: String(rows.length), filtered: String(Boolean(q)) } });
    return body;
  });
}

/**
 * One row per donor for a calendar year, counted as the person's yearly statement counts: every entry by its own date, so a gift refunded in a later
 * year stays in its year and the refund shows in the later one. The number of gifts leaves out those reversed within the same year.
 */
export function exportDonorYear(db: Database, user: string, workspace: string, raw: unknown) {
  return asDonorReader(db, user, workspace, async (tx, tenant) => {
    const { year } = yearInput.parse(raw);
    const { rows } = await gifts(tx, tenant, sql`select id from public.giving_ledger_entries where tenant_id = ${tenant} and gift_date >= make_date(${year}, 1, 1) and gift_date < make_date(${year + 1}, 1, 1)`);
    if (rows.length > CSV_MAX_ROWS) throw tooMany();
    const addresses = await emails(tx, tenant, user, rows);
    const undone = new Set(rows.filter((row) => row.kind === "reversal").map((row) => row.correctionOf));
    // A person by their record; a name typed without one by that name; gifts with neither share the Anonymous row.
    const donors = new Map<string, { name: string; email: string; gifts: number; totals: Map<string, bigint> }>();
    for (const row of rows) {
      const key = row.contactId ?? `name:${row.donor?.trim().toLocaleLowerCase() ?? ""}`;
      let donor = donors.get(key);
      if (!donor) donors.set(key, donor = { name: donorName(row), email: row.contactId ? addresses.get(row.contactId) ?? "" : "", gifts: 0, totals: new Map() });
      if (row.kind === "gift" && !undone.has(row.id)) donor.gifts += 1;
      donor.totals.set(row.currency, (donor.totals.get(row.currency) ?? 0n) + BigInt(row.amountCents));
    }
    const currencies = [...new Set(rows.map((row) => row.currency))].sort();
    const listed = [...donors.values()].filter((donor) => donor.gifts > 0 || [...donor.totals.values()].some((total) => total !== 0n))
      .sort((a, b) => a.name.localeCompare(b.name));
    const body = CSV_BOM + csvLine([column("donor"), column("email"), column("gifts"), ...currencies.map((currency) => message("Exports.giving.total", { currency }))])
      + listed.map((donor) => csvLine([donor.name, donor.email, donor.gifts, ...currencies.map((currency) => donor.totals.has(currency) ? centsText(donor.totals.get(currency)!.toString()) : "")])).join("");
    await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: "giving.donors.export", metadata: { year: String(year), rows: String(listed.length) } });
    return body;
  });
}
