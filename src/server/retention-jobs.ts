import type { Pool } from "pg";
import type { createPool } from "../db/pool";
import { syntheticReferralsEnabled } from "./church-referral-mode";
import { churchReferralRetention } from "./church-referral-retention";
import { requireWorkerRole, workerDatabaseUrl } from "./worker-role";

/** Also the clean-up schedule's `rule:` tasks (src/server/cleanup/run.ts). */
export const retentionRules = [
  "connect_responses", "connect_tombstones", "hosted_form_responses", "verified_contact_review", "closed_followup_cases",
  "newsletter_deliveries", "newsletter_clicks", "newsletter_automation_clicks",
  "giving_statement_rows", "community_live_prayers", "community_applications", "community_channel_messages", "community_direct_messages", "event_checkin_actions", "public_address_holds", "minister_reports", "community_reports", "community_harvest_reports", "discover_reports", "giving_reports", "church_listing_reports", "inquiries", "church_listing_facts", "serving_invitations", "audit_logs", "retention_run_logs",
] as const;

export type RetentionAlert = { rule: string; reason: "failed" | "stale"; errorCode: string | null };
export type RetentionAlertSender = (alert: RetentionAlert) => Promise<void>;
type HealthRow = { rule_name: string; last_run_at: Date | null; error_code: string | null; stale: boolean; alert_claimed: boolean };
type Outcome = { rule: string; durationMs: number; deleted: number; anonymised: number; flagged: number; errorCode: string | null };

export function retentionJobsEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.RETENTION_JOBS_ENABLED === "1";
}

export async function checkRetentionRules(pool: Pick<Pool, "query">, sendAlert?: RetentionAlertSender) {
  const { rows } = await pool.query<HealthRow>("select * from public.retention_job_health($1)", [Boolean(sendAlert)]);
  let alertFailed = false;
  for (const row of rows) {
    if (!row.alert_claimed || !sendAlert) continue;
    try {
      await sendAlert({ rule: row.rule_name, reason: row.error_code ? "failed" : "stale", errorCode: row.error_code });
    } catch {
      // Claim before invoking the hook so overlapping monitors and retries cannot send a second alert.
      alertFailed = true;
    }
  }
  const health = rows.map(row => ({
    rule: row.rule_name, lastRunAt: row.last_run_at, errorCode: row.error_code, stale: row.stale,
    healthy: !row.stale && row.error_code === null,
  }));
  return { healthy: health.every(rule => rule.healthy), alertFailed, rules: health };
}

export async function runRetentionRules(pool: Pick<Pool, "query">) {
  const outcomes: Outcome[] = [];
  for (const rule of retentionRules) {
    const started = performance.now();
    try {
      const { rows: [{ outcome }] } = await pool.query<{ outcome: Outcome }>("select public.retention_run_rule($1) as outcome", [rule]);
      outcomes.push(outcome);
    } catch {
      // Record a statement failure in a separate transaction, then continue with the other rules.
      await pool.query("select public.retention_run_rule($1, true)", [rule]).catch(() => undefined);
      outcomes.push({ rule, durationMs: Math.round(performance.now() - started), deleted: 0, anonymised: 0, flagged: 0, errorCode: "database_error" });
    }
  }
  return outcomes;
}

export async function runRetentionWorker(
  mode: string, env: NodeJS.ProcessEnv, openPool: typeof createPool,
  output: Pick<Console, "log" | "error">, sendAlert?: RetentionAlertSender,
): Promise<number> {
  // Both the sweep and the monitor are off until deliberately enabled, including in production.
  if (!retentionJobsEnabled(env)) return 0;
  let pool: Pool | undefined;
  try {
    if (mode !== "run" && mode !== "check") throw new Error("RETENTION_USAGE");
    const databaseUrl = workerDatabaseUrl(env);
    pool = openPool(databaseUrl);
    pool.on("error", () => output.error("retention_pool_failed"));
    await requireWorkerRole(pool);
    const runs = mode === "run" ? await runRetentionRules(pool) : [];
    // The restore record (0306): removed after 30 days whether or not it was ever exported. Its failure is reported like a rule's and stops nothing else.
    let restoreRecordsRemoved = 0;
    let restoreExpiryFailed = false;
    let restoreExpiryAlertFailed = false;
    if (mode === "run") {
      const started = performance.now();
      try {
        restoreRecordsRemoved = (await pool.query<{ n: number }>("select public.restore_journal_expire() as n")).rows[0].n;
      } catch {
        restoreExpiryFailed = true;
        runs.push({ rule: "restore_journal_expiry", durationMs: Math.round(performance.now() - started), deleted: 0, anonymised: 0, flagged: 0, errorCode: "database_error" });
        if (sendAlert) {
          try {
            await sendAlert({ rule: "restore_journal_expiry", reason: "failed", errorCode: "database_error" });
          } catch {
            restoreExpiryAlertFailed = true;
          }
        }
      }
    }
    const health = await checkRetentionRules(pool, sendAlert);
    if (restoreExpiryFailed) {
      health.healthy = false;
      health.alertFailed = health.alertFailed || restoreExpiryAlertFailed;
      health.rules.push({ rule: "restore_journal_expiry", lastRunAt: null, errorCode: "database_error", stale: false, healthy: false });
    }
    const referrals = syntheticReferralsEnabled({ ...env, DATABASE_URL: databaseUrl }) ? await churchReferralRetention(pool, mode === "run") : null;
    output.log(JSON.stringify({ runs, ...health, restoreRecordsRemoved, ...(referrals && { referrals }) }));
    const referralBacklog = referrals && (referrals.late || referrals.stale || (mode === "run" && referrals.backlog));
    return health.healthy && !health.alertFailed && !runs.some(run => run.errorCode) && !referralBacklog ? 0 : 1;
  } catch {
    output.error("retention_jobs_failed");
    return 1;
  } finally {
    await pool?.end().catch(() => output.error("retention_pool_close_failed"));
  }
}
