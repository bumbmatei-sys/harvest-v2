import { sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { zonedIsoDate } from "../lib/time-zone";
import { countedDay, mayCountIn } from "./giving-day";
import { giftAttribution, giftContact, supporterName } from "./giving-history";
import { ministryTimeZone } from "./ministry-time-zone";
import { can } from "./permissions";
import { withTenant } from "./tenancy";

/** Money of one currency, in cents. Amounts of different currencies are never added together. */
export type Money = { currency: string; cents: string };
export type MinistryPledge = { id: string; fundraisingId: string; fundraising: string; name: string | null; contactId: string | null; amountCents: string; giftedCents: string; currency: string; status: "pending" | "accepted" | "cancelled"; expectedOn: string | null; version: number };
export type Giver = { key: string; contactId: string | null; name: string | null; currency: string; cents: string; gifts: number; lastOn: string; firstOn: string; recurring: boolean; monthly: boolean };

const dead = sql`exists (select 1 from public.giving_ledger_entries r where (r.tenant_id, r.correction_of) = (g.tenant_id, g.id) and r.kind = 'reversal')`;

/**
 * The ministry's currencies, its own first: the one with the most gifts (corrections do not count), then, with no gifts, those of its fundraisers,
 * pledges and recurring gifts. There is no currency setting yet.
 */
export async function currencyOrder(tx: Transaction, tenantId: string) {
  return (await tx.execute<{ currency: string }>(sql`select currency from (
      select currency, 1 as gift from public.giving_ledger_entries where tenant_id = ${tenantId} and kind = 'gift'
      union all select currency, 0 from public.fundraising_campaigns where tenant_id = ${tenantId}
      union all select currency, 0 from public.fundraising_pledges where tenant_id = ${tenantId}
      union all select currency, 0 from public.giving_recurrences where tenant_id = ${tenantId}
    ) used group by currency order by sum(gift) desc, count(*) desc, currency`)).rows.map((row) => row.currency);
}

/** Every pledge of the ministry with what has been given towards it. Owners, admins and whoever may read givers; audited. */
export function listMinistryPledges(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenantId, _role, access) => {
    const contacts = can(access, "contacts:read");
    const { rows } = await tx.execute<MinistryPledge>(sql`
      select p.id, p.fundraising_id as "fundraisingId", f.title as fundraising, ${contacts ? sql`coalesce(c.name, p.supporter_name)` : sql`p.supporter_name`} as name,
        ${contacts ? sql`c.id` : sql`null::uuid`} as "contactId", p.amount_cents::text as "amountCents",
        coalesce((select sum(g.amount_cents) from public.giving_ledger_entries g where g.tenant_id = p.tenant_id and g.pledge_id = p.id), 0)::text as "giftedCents",
        p.currency, p.status, p.expected_on::text as "expectedOn", p.version
      from public.fundraising_pledges p
      join public.fundraising_campaigns f on (f.tenant_id, f.id) = (p.tenant_id, p.fundraising_id)
      left join public.contacts c on c.tenant_id = p.tenant_id and c.id = p.contact_id and c.erased_at is null
      where p.tenant_id = ${tenantId}
      order by p.expected_on nulls last, p.created_at, p.id`);
    const today = zonedIsoDate(new Date(), await ministryTimeZone(tx, tenantId));
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "giving.donors.read", metadata: { view: "pledges" } });
    return { pledges: rows, today, currencies: await currencyOrder(tx, tenantId) };
  });
}

/** One row per giver and currency for this year on the ministry's clock, the largest first. Gifts with nobody named are not a giver. Owners, admins and readers of givers; audited. */
export function listGivers(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "giving:read_donors", async (tx, tenantId, _role, access) => {
    const contacts = can(access, "contacts:read");
    const today = zonedIsoDate(new Date(), await ministryTimeZone(tx, tenantId)), year = Number(today.slice(0, 4));
    const { rows } = await tx.execute<Giver>(sql`
      with gifts as (
        select ${giftContact} as contact_id, case when ${giftContact} is null then ${supporterName} end as typed, g.currency, g.amount_cents, g.gift_date,
          g.kind, (g.kind = 'gift' and not ${dead}) as counts, ${countedDay} as counted_on
        from public.giving_ledger_entries g ${giftAttribution}
        where g.tenant_id = ${tenantId}
      ), givers as (
        select coalesce(contact_id::text, 'name:' || lower(typed)) as key, (array_agg(contact_id))[1] as contact_id, max(typed) as typed, currency,
          coalesce(sum(amount_cents) filter (where counted_on >= make_date(${year}, 1, 1) and counted_on < make_date(${year + 1}, 1, 1)), 0) as cents,
          count(*) filter (where counts and gift_date >= make_date(${year}, 1, 1) and gift_date < make_date(${year + 1}, 1, 1))::int as gifts,
          -- Someone whose only gift was refunded still has a date: that gift's.
          coalesce(max(gift_date) filter (where counts and gift_date < make_date(${year + 1}, 1, 1)), max(gift_date) filter (where kind = 'gift')) as last_on,
          min(gift_date) filter (where counts) as first_on
        from gifts where contact_id is not null or typed is not null
        group by coalesce(contact_id::text, 'name:' || lower(typed)), currency
      ), people as (
        -- The first gift is the person's first in any currency and any year, not only among the currencies given in this year.
        select givers.*, min(first_on) over (partition by key) as first_ever from givers
      )
      select v.key || ':' || v.currency as key, ${contacts ? sql`c.id` : sql`null::uuid`} as "contactId",
        case when v.contact_id is null then v.typed else ${contacts ? sql`c.name` : sql`null::text`} end as name,
        v.currency, v.cents::text as cents, v.gifts, v.last_on::text as "lastOn", coalesce(v.first_ever, v.last_on)::text as "firstOn",
        exists (select 1 from public.giving_recurrences r where r.tenant_id = ${tenantId} and (r.ends_on is null or r.ends_on >= ${today}::date) and r.currency = v.currency
          and (r.contact_id = v.contact_id or (v.contact_id is null and lower(r.supporter_name) = lower(v.typed)))) as recurring,
        exists (select 1 from public.giving_recurrences r where r.tenant_id = ${tenantId} and r.frequency = 'monthly' and (r.ends_on is null or r.ends_on >= ${today}::date) and r.currency = v.currency
          and (r.contact_id = v.contact_id or (v.contact_id is null and lower(r.supporter_name) = lower(v.typed)))) as monthly
      from people v left join public.contacts c on c.tenant_id = ${tenantId} and c.id = v.contact_id and c.erased_at is null
      -- Also someone with no gift this year whose year is not zero (a refund of an earlier gift), so Givers agrees with Gifts, Home and Finance.
      where v.gifts > 0 or v.cents <> 0
      order by v.cents desc, v.key`);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "giving.donors.read", metadata: { view: "givers" } });
    return { givers: rows, year, currencies: await currencyOrder(tx, tenantId) };
  });
}

/** The totals above the gifts list: this month, this year, and what is set to come every month. No names, so no donor read. */
export function giftTotals(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "giving:record", async (tx, tenantId) => {
    const today = zonedIsoDate(new Date(), await ministryTimeZone(tx, tenantId)), month = `${today.slice(0, 7)}-01`, year = `${today.slice(0, 4)}-01-01`;
    const order = await currencyOrder(tx, tenantId), at = (item: Money) => { const found = order.indexOf(item.currency); return found < 0 ? order.length : found; };
    const own = (rows: Money[]) => rows.sort((x, y) => at(x) - at(y) || x.currency.localeCompare(y.currency));
    const monthly = own((await tx.execute<Money>(sql`select currency, sum(amount_cents)::text as cents from public.giving_recurrences
      where tenant_id = ${tenantId} and frequency = 'monthly' and starts_on <= ${today}::date and (ends_on is null or ends_on >= ${today}::date) group by currency order by currency`)).rows);
    // The currency an empty total is written in.
    const monthEnd = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).toISOString().slice(0, 10);
    // One pass gives both periods; only the year's rows (and corrections) are read.
    const yearEnd = `${today.slice(0, 4)}-12-31`;
    const { rows: periods } = await tx.execute<{ currency: string; month: string | null; year: string | null }>(sql`
      select currency, sum(amount_cents) filter (where counted_on >= ${month}::date and counted_on <= ${monthEnd}::date)::text as month,
        sum(amount_cents) filter (where counted_on >= ${year}::date and counted_on <= ${yearEnd}::date)::text as year
      from (select g.currency, g.amount_cents, ${countedDay} as counted_on from public.giving_ledger_entries g
        where g.tenant_id = ${tenantId} and ${mayCountIn(year, yearEnd)}) entries
      group by currency`);
    const of = (period: "month" | "year") => own(periods.flatMap((row) => row[period] === null ? [] : [{ currency: row.currency, cents: row[period] }]));
    return { thisMonth: of("month"), thisYear: of("year"), everyMonth: monthly, monthStart: month, monthEnd, currency: order[0] ?? "USD" };
  });
}
