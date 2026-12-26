import type { Pool } from "pg";
import { sweepBioGallery } from "../bio-gallery-cleanup-worker";
import { churchReferralRetention } from "../church-referral-retention";
import { runChatPurge } from "../community-chat-retention";
import { runRetention } from "../connect-retention";
import { sweepEventCovers } from "../event-cover-cleanup-worker";
import { retentionRules } from "../retention-jobs";
import { sweepSocialUploads } from "../social/social-upload-cleanup";

/**
 * The one clean-up schedule: every clean-up the app promises, in one list. Each task is small and safe to run again; one that fails
 * never stops the others. No task erases a ministry: that job stays off and is not part of this list.
 */
export type CleanupStorage = { deleteObject(key: string): Promise<void>; abortMultipart(key: string, uploadId: string): Promise<void> };
export type CleanupContext = {
  pool: Pool;
  /** Asked for only when there is an object to erase, so a run with nothing to erase needs no storage settings. */
  storage: () => CleanupStorage;
  /** The provider release notes of deleted accounts and removed connections. Absent while no provider is connected; waiting notes still raise an alert. */
  officeReleases?: () => Promise<unknown>;
  socialReleases?: () => Promise<unknown>;
  /** Only for synthetic Connect intake (tests and development). */
  syntheticIntake?: boolean;
  /** Called before each task, to keep the job's lease. */
  between?: () => Promise<void>;
  log?: Pick<Console, "error">;
};
export type CleanupTask = { name: string; run(context: CleanupContext): Promise<void> };

const BATCH = 250, MAX_BATCHES = 20, FILES = 50;

/** Calls a worker function in batches until it has nothing left (or the run has done enough for one day). */
function batched(name: string, statement: string): CleanupTask {
  return { name, async run({ pool }) {
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      const { rows: [row] } = await pool.query<{ n: number }>(`select ${statement} as n`, [BATCH]);
      if (!row?.n) return;
    }
  } };
}

/** A function that arrives with another change: called once it exists, nothing before. */
function joined(name: string, signature: string, call: string): CleanupTask {
  return { name, async run({ pool }) {
    const { rows: [row] } = await pool.query<{ here: boolean }>("select to_regprocedure($1) is not null as here", [signature]);
    if (row?.here) await pool.query(`select ${call}`);
  } };
}

function failedSweep(result: { failed: number }) {
  if (result.failed) throw new Error("CLEANUP_OBJECTS_LEFT");
}

const lazy = (storage: () => CleanupStorage): CleanupStorage => ({
  deleteObject: (key) => storage().deleteObject(key),
  abortMultipart: (key, id) => storage().abortMultipart(key, id),
});

/** Uploads never finished, copies of team photos taken back, and files deleted 30 days ago: the object first, then its row. */
async function fileCopies({ pool, storage }: CleanupContext) {
  const skipped: string[] = [];
  for (let index = 0; index < FILES; index++) {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query("begin");
      const { rows: [file] } = await client.query<{ file_id: string; object_key: string; multipart_id: string | null; reason: string }>(
        "select * from public.cleanup_file_take($1::uuid[])", [skipped]);
      if (!file) { await client.query("commit"); break; }
      try {
        if (file.multipart_id) await storage().abortMultipart(file.object_key, file.multipart_id);
        await storage().deleteObject(file.object_key);
        await client.query("select public.cleanup_file_done($1, $2)", [file.file_id, file.reason]);
        await client.query("commit");
      } catch {
        await client.query("rollback");
        skipped.push(file.file_id);
      }
    } catch (error) {
      await client.query("rollback").catch(() => { discard = true; });
      throw error;
    } finally { client.release(discard); }
  }
  failedSweep({ failed: skipped.length });
}

export const cleanupTasks: CleanupTask[] = [
  { name: "connect_retention", async run({ pool }) {
    try {
      failedSweep(await runRetention(pool, { maxBatches: 2 }));
    } catch (error) {
      await pool.query("select public.connect_retention_record_failure($1)", ["sweep_failed"]).catch(() => undefined);
      throw error;
    }
  } },
  { name: "connect_synthetic", async run({ pool, syntheticIntake }) {
    if (!syntheticIntake) return;
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.connect_intake_mode','synthetic',true)");
      await client.query("select public.purge_connect_invitations()");
      await client.query("select public.purge_connect_intake()");
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally { client.release(); }
  } },
  { name: "chat", async run({ pool }) {
    try { await runChatPurge(pool, { maxBatches: 5 }); }
    catch (error) {
      await pool.query("select public.community_chat_purge_record_failure($1)", ["sweep_failed"]).catch(() => undefined);
      throw error;
    }
  } },
  batched("newsletter_deliveries", "public.newsletter_purge_deliveries($1)"),
  batched("documents_bin", "public.docs_purge_trash(least($1, 100))"),
  batched("community_applications", "public.community_purge_applications($1)"),
  batched("community_notifications", "public.community_purge_notifications($1)"),
  batched("ad_leads", "public.ads_leads_prune($1)"),
  batched("ad_results", "public.ads_results_prune($1)"),
  batched("social_analytics", "public.social_analytics_prune($1)"),
  batched("message_me", "public.cleanup_bio_messages($1)"),
  batched("unconfirmed_signups", "public.cleanup_unconfirmed_signups($1)"),
  batched("import_rows", "public.cleanup_import_rows($1)"),
  batched("provider_callbacks", "public.cleanup_callbacks($1)"),
  batched("sign_in_counters", "public.cleanup_sign_in_counters($1)"),
  // The retention rules, one task each, so one failing rule is one alert.
  ...retentionRules.map((rule): CleanupTask => ({ name: `rule:${rule}`, async run({ pool }) {
    try { await pool.query("select public.retention_run_rule($1)", [rule]); }
    catch (error) {
      await pool.query("select public.retention_run_rule($1, true)", [rule]).catch(() => undefined);
      throw error;
    }
  } })),
  { name: "restore_records", async run({ pool }) { await pool.query("select public.restore_journal_expire()"); } },
  { name: "church_referrals", async run({ pool }) { await churchReferralRetention(pool, true); } },
  { name: "privacy_requests", async run({ pool }) {
    try { await pool.query("select public.crm_rights_retention_run($1)", [BATCH]); }
    catch (error) {
      await pool.query("select public.crm_rights_retention_run($1, true)", [BATCH]).catch(() => undefined);
      throw error;
    }
  } },
  { name: "live_heartbeats", async run({ pool }) { await pool.query("select public.community_live_purge_heartbeats()"); } },
  { name: "social_uploads", async run({ pool, storage }) { failedSweep(await sweepSocialUploads(pool, lazy(storage))); } },
  { name: "event_covers", async run({ pool, storage }) { failedSweep(await sweepEventCovers(pool, lazy(storage))); } },
  { name: "link_page_photos", async run({ pool, storage }) { failedSweep(await sweepBioGallery(pool, lazy(storage))); } },
  { name: "file_copies", run: fileCopies },
  { name: "office_releases", async run({ officeReleases }) { await officeReleases?.(); } },
  { name: "social_releases", async run({ socialReleases }) { await socialReleases?.(); } },
  // Booking (0430) and one-time form keys: joined when their changes are in.
  joined("booking", "public.booking_cleanup(integer,integer)", "public.booking_cleanup(30, 12)"),
  joined("form_keys", "public.request_repeats_clear()", "public.request_repeats_clear()"),
];

export type CleanupAlert = { task: string; reason: "failed" | "not_run" | "waiting" };

/** What needs a person, one alert line each. Also the monitor: a schedule that stopped shows as "not_run" after two days. */
export async function checkCleanup(pool: Pick<Pool, "query">, tasks: CleanupTask[] = cleanupTasks, log: Pick<Console, "error"> = console): Promise<CleanupAlert[]> {
  const { rows } = await pool.query<CleanupAlert>("select * from public.cleanup_health($1::text[])", [tasks.map((task) => task.name)]);
  for (const { task, reason } of rows) log.error(JSON.stringify({ event: "cleanup_alert", task, reason }));
  return rows;
}

export async function runCleanup(context: CleanupContext, tasks: CleanupTask[] = cleanupTasks) {
  const failed: string[] = [];
  for (const task of tasks) {
    await context.between?.();
    let ok = true;
    try { await task.run(context); } catch { ok = false; failed.push(task.name); }
    await context.pool.query("select public.cleanup_record($1, $2)", [task.name, ok]);
  }
  const alerts = await checkCleanup(context.pool, tasks, context.log);
  return { failed, alerts };
}
