import type { Pool } from "pg";
import { createPool } from "../../db/pool";
import { runCleanup, type CleanupStorage } from "../../server/cleanup/run";
import { createStorageDeleter } from "../../server/storage/s3-connection";
import { runSocialReleases } from "../../server/social/release-worker";
import { fileScanOn, runFileScans } from "../../server/files/scan-gate";
import { syntheticIntakeEnabled } from "../../server/connect-intake-mode";
import { newsletterWorkerEnabled } from "../../server/newsletter-campaigns/worker";
import { FakeNewsletterProvider } from "../../server/newsletter-campaigns/fake-provider";
import { automationsWorkerFlag, runNewsletterAutomations, type AutomationsPort } from "../../server/newsletter-automations-worker";
import { runSocialAutoDm } from "../../server/social/auto-dm-worker";
import { socialPublishGateOpen, socialRouteDeps } from "../../server/social-publish-gate";
import { runSocialAnalyticsRefresh } from "../../server/social/analytics-worker";
import { FakeProvider } from "../../server/social/fake-provider";
import { createReplyHandoff, type ReplyHandoff } from "../../server/social/inbox-reply-handoff";
import { runSocialInboxReplies } from "../../server/social/inbox-reply-worker";
import { runSocialPublisher } from "../../server/social/publisher";
import { runtimeConnectionString } from "../../db/request";
import { jobEnabled, type JobName, type JobPort } from "./dispatch";
import { leasedJobPort, type JobBindings } from "./lease";

export type ExecutionBindings = JobBindings & {
  HARVEST_SOCIAL_PUBLISHER?: string;
  HARVEST_CONNECT_INTAKE?: string;
  HARVEST_CONNECT_TEST_KEY?: string;
  HARVEST_COMMUNITIES?: string;
  HARVEST_FILE_SCAN?: string;
  HARVEST_NEWSLETTER_AUTOMATIONS?: string;
  HARVEST_NEWSLETTER_AUTOMATIONS_WORKER_ENABLED?: string;
  HARVEST_NEWSLETTER_TOKEN_KEY?: string;
  HARVEST_NEWSLETTER_SUPPRESSION_KEYS?: string;
  HARVEST_SOCIAL_AUTO_DM_KEY?: string;
};

const socialJobs = new Set<JobName>(["social_publish", "social_inbox", "social_analytics", "social_auto_dm"]);
const hexKey = /^[0-9a-f]{64}$/i;

function localTestUrl(env: ExecutionBindings) {
  if (env.HARVEST_ENV !== "local") throw new Error("LOCAL_JOB_FIXTURE_REQUIRED");
  const url = runtimeConnectionString(env.WORKER_HYPERDRIVE?.connectionString, "worker");
  const parsed = new URL(url);
  if (!["127.0.0.1", "localhost"].includes(parsed.hostname) || parsed.search || parsed.hash ||
      !/^\/harvest_test(?:_|$)/.test(parsed.pathname)) {
    throw new Error("LOCAL_JOB_FIXTURE_REQUIRED");
  }
  return url;
}

export function createWorkerJobPort(env: ExecutionBindings, options: {
  // Only the standalone local harness injects an allowlist and transient fake inbox work.
  allowed?: (job: JobName) => boolean;
  handoff?: ReplyHandoff;
  storage?: () => CleanupStorage;
  // No office provider is connected to the worker yet: a test hands one in, and waiting notes raise an alert meanwhile.
  officeReleases?: (pool: Pool) => Promise<unknown>;
} = {}): JobPort {
  const mode = {
    NODE_ENV: env.HARVEST_ENV === "local" ? "test" : "production",
    VERCEL_ENV: process.env.VERCEL_ENV,
    HARVEST_COMMUNITIES: env.HARVEST_COMMUNITIES,
    HARVEST_NEWSLETTER_AUTOMATIONS: env.HARVEST_NEWSLETTER_AUTOMATIONS,
    [automationsWorkerFlag]: env.HARVEST_NEWSLETTER_AUTOMATIONS_WORKER_ENABLED,
    HARVEST_NEWSLETTER_TOKEN_KEY: env.HARVEST_NEWSLETTER_TOKEN_KEY,
    HARVEST_NEWSLETTER_SUPPRESSION_KEYS: env.HARVEST_NEWSLETTER_SUPPRESSION_KEYS,
  };
  const jobs = leasedJobPort(env, async ({ job }, lease) => {
    const query = async <R extends Record<string, unknown>>(statement: string, values?: unknown[]) =>
      lease.transaction(connection => connection.query<R>(statement, values));

    switch (job) {
      case "cleanup": {
        await lease.renew();
        const pool = createPool(localTestUrl(env), 2);
        try {
          const social = env.HARVEST_SOCIAL_PUBLISHER === "test" && socialPublishGateOpen(mode) ? socialRouteDeps(mode) : undefined;
          const { failed } = await runCleanup({
            pool,
            storage: options.storage ?? (() => createStorageDeleter()),
            socialReleases: social && (() => runSocialReleases(pool, social.provider)),
            officeReleases: options.officeReleases && (() => options.officeReleases!(pool)),
            syntheticIntake: syntheticIntakeEnabled({ ...mode, DATABASE_URL: localTestUrl(env),
              HARVEST_CONNECT_INTAKE: env.HARVEST_CONNECT_INTAKE, HARVEST_CONNECT_TEST_KEY: env.HARVEST_CONNECT_TEST_KEY }),
            between: () => lease.renew(),
          });
          if (failed.length) throw new Error("WORKER_CLEANUP_FAILED");
        } finally { await pool.end(); }
        return lease.finish(true);
      }
      case "file_scan":
        await lease.renew();
        await runFileScans(query);
        return lease.finish(true);
      case "newsletter_automations": {
        await lease.renew();
        const result = await runNewsletterAutomations({
          query: ((statement: string, values?: unknown[]) => query(statement, values)) as AutomationsPort["query"],
          transaction: run => lease.transaction(run),
        }, mode as NodeJS.ProcessEnv, new FakeNewsletterProvider(), { limit: 10 });
        if (!result) throw new Error("WORKER_JOB_DISABLED");
        return lease.finish(true);
      }
      case "social_publish":
      case "social_inbox":
      case "social_analytics":
      case "social_auto_dm": {
        const deps = socialRouteDeps(mode);
        if (!deps.enabled) throw new Error("WORKER_FAKE_PROVIDER_REQUIRED");
        const fake = deps.provider("fake");
        if (!(fake instanceof FakeProvider)) throw new Error("WORKER_FAKE_PROVIDER_REQUIRED");
        await lease.renew();
        if (job === "social_publish") {
          const result = await runSocialPublisher({
            query: <R extends Record<string, unknown>>(statement: string, values?: unknown[]) =>
              lease.transaction(async connection => {
                const result = await connection.query<R>(statement, values);
                if (statement === "select public.social_publish_claim($1, $2) as claimed") {
                  const claims = result.rows[0]?.claimed;
                  if (!Array.isArray(claims) || claims.some(claim => claim.provider !== "fake" || claim.delivery == null)) {
                    throw new Error("GROUPED_FAKE_PUBLISHER_REQUIRED");
                  }
                }
                return result;
              }),
          }, deps.provider, { batch: 1 });
          if (result.errored || result.stale) throw new Error("WORKER_PUBLISH_INCOMPLETE");
        } else if (job === "social_inbox") {
          const result = await runSocialInboxReplies({ query }, { fake, handoff: options.handoff ?? createReplyHandoff(), batch: 2 });
          if (result.error || result.stale) throw new Error("WORKER_INBOX_INCOMPLETE");
        } else if (job === "social_auto_dm") {
          await runSocialAutoDm({ query, transaction: (fn) => lease.transaction(fn) }, { fake, recipientKey: Buffer.from(env.HARVEST_SOCIAL_AUTO_DM_KEY!, "hex"), limit: 2 });
        } else {
          const result = await runSocialAnalyticsRefresh({ query }, fake, 2);
          if (result.stale) throw new Error("WORKER_ANALYTICS_INCOMPLETE");
        }
        return lease.finish(true);
      }
    }
  });

  return { async run(dispatch) {
    const { job } = dispatch;
    if (!(options.allowed ?? jobEnabled)(job)) throw new Error("WORKER_JOB_DISABLED");
    if (mode.NODE_ENV === "production" || process.env.NODE_ENV === "production" || mode.VERCEL_ENV === "production") {
      throw new Error("LOCAL_JOB_FIXTURE_REQUIRED");
    }
    localTestUrl(env);
    if (socialJobs.has(job) && (env.HARVEST_SOCIAL_PUBLISHER !== "test" || !socialPublishGateOpen(mode))) {
      throw new Error("WORKER_FAKE_PROVIDER_REQUIRED");
    }
    if (job === "file_scan" && !fileScanOn({ HARVEST_FILE_SCAN: env.HARVEST_FILE_SCAN, HARVEST_ENV: env.HARVEST_ENV, NODE_ENV: mode.NODE_ENV })) throw new Error("WORKER_JOB_DISABLED");
    if (job === "newsletter_automations" && (env.HARVEST_NEWSLETTER_AUTOMATIONS !== "1" || !newsletterWorkerEnabled(mode, automationsWorkerFlag))) {
      throw new Error("WORKER_JOB_DISABLED");
    }
    if (job === "social_auto_dm" && !hexKey.test(env.HARVEST_SOCIAL_AUTO_DM_KEY ?? "")) throw new Error("WORKER_JOB_DISABLED");
    return jobs.run(dispatch);
  } };
}
