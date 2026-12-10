import { sql } from "drizzle-orm";
import { message } from "../i18n/messages";
import type { Database, Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { can } from "../lib/permissions";
import { uuidInput } from "../lib/contact-input";
import { loadLiveContact } from "./contacts";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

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
};

const giftColumns = sql`g.id, g.kind, g.gift_date::text as date, g.currency, g.amount_cents::text as "amountCents",
  coalesce(g.campaign_id, f.campaign_id) as "campaignId", g.fundraising_id as "fundraisingId",
  g.fund_name as "fundName", g.method_label as "methodLabel", g.reference, g.correction_of as "correctionOf", g.reason, ${giftWasReversed} as reversed`;
const fundraisingCampaignJoin = sql`left join public.fundraising_campaigns f on (f.tenant_id, f.id) = (g.tenant_id, g.fundraising_id)`;

export async function personGivingEntries(tx: Transaction, tenant: string, person: string, year?: number, limit?: number) {
  return (await tx.execute<GivingEntry>(sql`
    select ${giftColumns}
    from public.giving_ledger_entries g
    ${giftAttribution}
    ${fundraisingCampaignJoin}
    where g.tenant_id = ${tenant} and ${giftContact} = ${person}
      ${year === undefined ? sql.empty() : sql`and g.gift_date >= make_date(${year}, 1, 1) and g.gift_date < make_date(${year + 1}, 1, 1)`}
    order by g.gift_date, g.confirmed_at, g.id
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
