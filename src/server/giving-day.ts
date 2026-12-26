import { sql } from "drizzle-orm";

/**
 * The one rule for which day a ledger entry counts on, used by every place that adds up giving (Home, Gifts, Givers, Finance, a person's Giving tab,
 * the yearly statement and the year file): a gift counts on its own day; a correction counts on the day of the gift it corrects; a refund is real money
 * going back and counts on the day it was made. The stored date of a correction stays the day it was made, as history, so this applies to corrections
 * recorded earlier too. The query must name the ledger `g`.
 */
export const countedDay = sql`(case when g.kind = 'reversal' and g.reason is distinct from 'refunded'
  then coalesce((select o.gift_date from public.giving_ledger_entries o where o.tenant_id = g.tenant_id and o.id = g.correction_of), g.gift_date)
  else g.gift_date end)`;
