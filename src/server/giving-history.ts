import { sql } from "drizzle-orm";
import { z } from "zod";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { can } from "../lib/permissions";
import { uuidInput } from "../lib/contact-input";
import { loadLiveContact } from "./contacts";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { identifierSearch } from "./crm-identifiers";
import { countedDay } from "./giving-day";

export function requireGivingContactAccess(access: string) {
  if (!can(access, "contacts:read")) throw new AccessError(403, message("Errors.workspaceAccessDenied"));
}

// For a reversal, attribution follows its original gift. Pledge-backed gifts use the pledge's detachable attribution.
export const giftAttribution = sql`
  left join public.giving_contact_links l on (l.tenant_id, l.entry_id) =
    (g.tenant_id, case when g.kind = 'reversal' then g.correction_of else g.id end)
  left join public.fundraising_pledges p on (p.tenant_id, p.id) = (g.tenant_id, g.pledge_id)
`;
export const giftContact = sql`coalesce(l.contact_id, p.contact_id)`;
export const supporterName = sql`coalesce(l.supporter_name, p.supporter_name)`;
export const giftWasReversed = sql`exists (
  select 1 from public.giving_ledger_entries r
  where (r.tenant_id, r.correction_of) = (g.tenant_id, g.id) and r.kind = 'reversal'
)`;

/**
 * A ledger search condition on who gave: the donor's name, or their whole email address or its domain (addresses are sealed, so no part of one can
 * match). Only for a reader of donors and contacts: for anyone else a gift is never found by its donor.
 */
export async function giftDonorSearch(tenant: string, q: string) {
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const address = q.includes("@") ? await identifierSearch(tenant, sql`c.id`, q) : undefined;
  return sql`id in (select g.id from public.giving_ledger_entries g ${giftAttribution}
    left join public.contacts c on c.tenant_id = g.tenant_id and c.id = ${giftContact} and c.erased_at is null
    where g.tenant_id = ${tenant} and (public.search_fold(coalesce(c.name, ${supporterName})) like public.search_fold(${like}) ${address ? sql`or ${address}` : sql.empty()}))`;
}

/** The giver of each of these entries, for a reader of donors: the contact's name (for a reader of contacts), else the name typed on the gift. */
export async function giftDonorNames(tx: Transaction, tenant: string, ids: string[], contacts: boolean) {
  if (!ids.length) return new Map<string, string | null>();
  const { rows } = await tx.execute<{ id: string; name: string | null }>(sql`
    select g.id::text as id, ${contacts ? sql`coalesce(c.name, ${supporterName})` : supporterName} as name
    from public.giving_ledger_entries g ${giftAttribution}
    ${contacts ? sql`left join public.contacts c on (c.tenant_id, c.id) = (g.tenant_id, ${giftContact}) and c.erased_at is null` : sql.empty()}
    where g.tenant_id = ${tenant} and g.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
  return new Map(rows.map((row) => [row.id, row.name]));
}

export type GivingEntry = {
  id: string;
  kind: "gift" | "reversal";
  date: string;
  currency: string;
  amountCents: string;
  campaignId: string | null;
  fundraisingId: string | null;
  fundName: string | null;
  methodLabel: string | null;
  reference: string | null;
  correctionOf: string | null;
  reason: string | null;
  reversed: boolean;
  /** For a refund or correction: the day of the gift it takes back. */
  originalDate?: string | null;
  /** For a gift that was refunded: the day the refund was made. */
  refundedOn?: string | null;
};

const giftIdentityColumns = sql`g.id, g.kind, ${countedDay}::text as date, g.currency, g.amount_cents::text as "amountCents",
  coalesce(g.campaign_id, f.campaign_id) as "campaignId", g.fundraising_id as "fundraisingId",
  g.fund_name as "fundName", g.correction_of as "correctionOf"`;
const giftColumns = sql`${giftIdentityColumns}, g.method_label as "methodLabel", g.reference, g.reason, ${giftWasReversed} as reversed,
  (select o.gift_date::text from public.giving_ledger_entries o where o.tenant_id = g.tenant_id and o.id = g.correction_of and g.kind = 'reversal') as "originalDate",
  (select r.gift_date::text from public.giving_ledger_entries r where (r.tenant_id, r.correction_of) = (g.tenant_id, g.id) and r.kind = 'reversal' and r.reason = 'refunded') as "refundedOn"`;
const fundraisingCampaignJoin = sql`left join public.fundraising_campaigns f on (f.tenant_id, f.id) = (g.tenant_id, g.fundraising_id)`;

const giftPageInput = z.object({
  offset: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().max(2_147_483_647)).default(0),
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().min(1).max(200)).default(50),
}).strict();

type GiftListEntry = Omit<GivingEntry, "reason"> & {
  donorName: string | null;
  reason: "refunded" | "corrected" | null;
};
type GiftListPage = { entries: GiftListEntry[]; count: number };

export function listGifts(db: Database, user: string, workspace: string, raw: unknown) {
  return withTenant(db, user, uuidInput.parse(workspace), "giving:record", async (tx, tenant, _role, access) => {
    const { limit, offset } = giftPageInput.parse(raw);
    const canReadDonors = can(access, "giving:read_donors");
    const canReadContacts = canReadDonors && can(access, "contacts:read");
    const donorName = canReadContacts ? sql`coalesce(c.name, ${supporterName})` : canReadDonors ? supporterName : sql`null::text`;
    const { rows: [page] } = await tx.execute<GiftListPage>(sql`
      with page as (
        select g.* from public.giving_ledger_entries g
        where g.tenant_id = ${tenant}
        order by ${countedDay} desc, g.id limit ${limit} offset ${offset}
      ),
      entries as (
        select ${giftIdentityColumns}, ${donorName} as "donorName",
          coalesce(g.method_label, original.method_label) as "methodLabel",
          coalesce(g.reference, original.reference) as reference, reversal.id is not null as reversed,
          case when coalesce(g.reason, reversal.reason) = 'refunded' then 'refunded'
            when g.correction_of is not null or reversal.id is not null then 'corrected' end as reason
        from page g
        ${fundraisingCampaignJoin}
        left join public.giving_ledger_entries original
          on g.kind = 'reversal' and (original.tenant_id, original.id) = (g.tenant_id, g.correction_of)
        left join public.giving_ledger_entries reversal
          on reversal.kind = 'reversal' and (reversal.tenant_id, reversal.correction_of) = (g.tenant_id, g.id)
        ${canReadDonors ? giftAttribution : sql.empty()}
        ${canReadContacts ? sql`left join public.contacts c
          on (c.tenant_id, c.id) = (g.tenant_id, ${giftContact}) and c.erased_at is null` : sql.empty()}
      )
      select (select coalesce(jsonb_agg(entries order by date desc, id), '[]') from entries) as entries,
        (select count(*)::int from public.giving_ledger_entries where tenant_id = ${tenant}) as count
    `);
    return { ...page, limit, offset };
  });
}

export async function personGivingEntries(tx: Transaction, tenant: string, person: string, year?: number, limit?: number) {
  return (await tx.execute<GivingEntry>(sql`
    select ${giftColumns}
    from public.giving_ledger_entries g
    ${giftAttribution}
    ${fundraisingCampaignJoin}
    where g.tenant_id = ${tenant} and ${giftContact} = ${person}
      ${year === undefined ? sql.empty() : sql`and ${countedDay} >= make_date(${year}, 1, 1) and ${countedDay} < make_date(${year + 1}, 1, 1)`}
    order by ${countedDay}, g.confirmed_at, g.id
    ${limit === undefined ? sql.empty() : sql`limit ${limit}`}
  `)).rows;
}

export async function giftForReceipt(tx: Transaction, tenant: string, entry: string) {
  const { rows: [gift] } = await tx.execute<GivingEntry & { contactId: string | null; supporterName: string | null }>(sql`
    select ${giftColumns}, ${giftContact} as "contactId", ${supporterName} as "supporterName"
    from public.giving_ledger_entries g
    ${giftAttribution}
    ${fundraisingCampaignJoin}
    where g.tenant_id = ${tenant} and g.id = ${entry} and g.kind = 'gift'
  `);
  if (!gift) throw new AccessError(404, message("Errors.theRelatedRecordIsNotAvailable"));
  return gift;
}

export function givingSummary(entries: GivingEntry[]) {
  const totals = new Map<string, bigint>();
  let firstGiftDate: string | null = null, lastGiftDate: string | null = null, count = 0, activeCount = 0;
  for (const entry of entries) {
    totals.set(entry.currency, (totals.get(entry.currency) ?? 0n) + BigInt(entry.amountCents));
    if (entry.kind === "gift") {
      firstGiftDate ??= entry.date;
      lastGiftDate = entry.date;
      count++;
      if (!entry.reversed) activeCount++;
    }
  }
  return { totals: [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => ({
    currency, amountCents: amount.toString(),
  })), firstGiftDate, lastGiftDate, count, activeCount };
}

export function donorGivingHistory(db: Database, user: string, workspace: string, contact: string) {
  const person = uuidInput.parse(contact);
  return withTenant(db, user, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenant, _role, access) => {
    requireGivingContactAccess(access);
    await loadLiveContact(tx, tenant, person);
    const entries = await personGivingEntries(tx, tenant, person);
    await tx.insert(auditLogs).values({ tenantId: tenant, actorId: user, action: "giving.donors.read", metadata: { view: "history" } });
    return { entries, ...givingSummary(entries) };
  });
}
