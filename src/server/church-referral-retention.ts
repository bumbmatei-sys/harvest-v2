import type { Pool } from "pg";

type Batch = {
  deleted: number;
  invitations: number;
  counters: number;
  audit: number;
  backlog: boolean;
  late: boolean;
  stale: boolean;
};

export async function churchReferralRetention(pool: Pick<Pool, "query">, run: boolean, batchSize = 250) {
  const limit = Math.min(Math.max(Math.trunc(batchSize), 1), 250);
  const totals: Batch = { deleted: 0, invitations: 0, counters: 0, audit: 0, backlog: false, late: false, stale: false };
  for (let batch = 0; batch < (run ? 50 : 1); batch++) {
    const { rows: [{ result }] } = await pool.query<{ result: Batch }>(
      "select public.church_referral_retention($1, $2) as result", [run, limit]);
    totals.deleted += result.deleted;
    totals.invitations += result.invitations;
    totals.counters += result.counters;
    totals.audit += result.audit;
    totals.backlog = result.backlog;
    totals.late = result.late;
    totals.stale = result.stale;
    if (!run || Math.max(result.deleted, result.invitations, result.counters, result.audit) < limit) break;
  }
  return totals;
}
