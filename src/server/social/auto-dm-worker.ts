import { createHmac, randomUUID } from "node:crypto";
import { autoDmCapabilities, autoDmOpen, autoDmRuleInput, matchAutoDm, renderAutoDm, type AutoDmPlatform, type AutoDmRule } from "../../lib/social/auto-dm";
import { FakeProvider } from "./fake-provider";
import { credentialBinding, openCredential } from "./credential-envelope";
import type { InboxMedia, InboxReplyQuery } from "./inbox-contract";
import { exceedsLimit, planLimit, type PlanId } from "../../lib/plan-catalog";
import { planEnforcementEnabled } from "../plans";
import { SocialProviderError, type SocialProvider, type SocialSender } from "./port";
import type { SocialCredential } from "./types";

export const SOCIAL_AUTO_DM_SENDER_ENABLED = false;
type Queryable = { query<R extends Record<string, unknown>>(query: string, values: unknown[]): Promise<{ rows: R[] }> };
type PoolClient = Queryable & { release(): void };
type Pool = Queryable & {
  connect?: () => Promise<PoolClient>;
  transaction?: <T>(fn: (client: Queryable) => Promise<T>) => Promise<T>;
};
type Job = {
  tenant_id: string; id: string; connection_id: string; lease: string; state: "leased" | "unknown";
  event_type: "message.received" | "comment.received"; subject_ref: string; activity_ref: string; occurred_at: string;
  platform: AutoDmPlatform; external_account_ref: string; credential_envelope: unknown; published_post_ref: string | null;
  rule: unknown; provider_post_ref: string | null; step: "primary" | "public" | "followup";
  prefix: "rule" | "away" | null; policy_revision: number | null; timezone: string | null;
  hours: { day: number; start: string; end: string }[] | null; away_template: string | null;
  file_id: string | null; file_key: string | null; file_mime: string | null; file_size: number | null;
};
type ResultState = "queued" | "sent" | "unknown" | "skipped" | "handed_off";
type Options = { fake: SocialProvider & SocialSender & { id: "fake" }; recipientKey: Buffer; limit?: number;
  now?: () => Date; media?: (key: string, mime: string) => Promise<{ url: string; expiresAt: Date }> };

async function withTransaction<T>(pool: Pool, fn: (client: Queryable) => Promise<T>): Promise<T> {
  if (pool.transaction) {
    return pool.transaction(fn);
  }
  if (pool.connect) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN", []);
      const value = await fn(client);
      await client.query("COMMIT", []);
      return value;
    } catch (error) {
      await client.query("ROLLBACK", []).catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  throw new Error("AUTO_DM_POOL_TRANSACTION_REQUIRED");
}

/** Uses the separate inbox sender port only after the worker role reserves dispatch. */
export async function runSocialAutoDm(pool: Pool, { fake, recipientKey, limit = 5, now = () => new Date(), media }: Options) {
  if (fake.id !== "fake" || recipientKey.length < 32) throw new Error("AUTO_DM_WORKER_UNAVAILABLE");
  const { rows: [{ jobs }] } = await pool.query<{ jobs: Job[] }>("select public.social_auto_dm_claim($1) as jobs", [limit]);
  const result: Record<string, number> = { leased: jobs.length };
  for (const job of jobs) {
    const params = [job.tenant_id, job.id, job.lease];
    const idempotencyKey = `harvest-auto-dm:${job.tenant_id}:${job.id}`;
    let recipient: string | null = null, conversation: string | null = null;
    const finish = async (state: ResultState, reason: string | null = null, ref: string | null = null, delay = 0) => {
      const { rows: [row] } = await pool.query<{ state: string }>(
        "select public.social_auto_dm_finish($1,$2,$3,$4,$5,$6,$7,$8,$9) as state", [...params, state, reason, ref, delay, recipient, conversation]);
      result[row.state] = (result[row.state] ?? 0) + 1;
    };
    try {
      const rule = autoDmRuleInput.safeParse(job.rule);
      if (!rule.success || autoDmCapabilities(job.platform)[rule.data.trigger] === "unavailable") {
        await finish(job.state === "unknown" ? "unknown" : "skipped", "ineligible"); continue;
      }
      const credential: SocialCredential = openCredential(job.credential_envelope, credentialBinding(job.tenant_id, job.connection_id));
      const signal = AbortSignal.timeout(10_000);
      const account = { accountRef: job.external_account_ref, platform: job.platform, signal };
      // A previous send may have been accepted even if the triggering evidence has disappeared.
      if (job.state === "unknown") {
        try {
          const found = await fake.reconcileInboxReply(credential, { ...account, idempotencyKey, ref: job.subject_ref,
            kind: job.event_type === "comment.received" ? "comment" : "dm",
            mode: job.step === "public" ? "comment" : job.event_type === "comment.received" ? "private" : "message",
            targetRef: job.event_type === "comment.received" ? job.activity_ref : null });
          if (found) await finish("sent", null, found.ref);
          else await finish("unknown", "provider_error", null, 30);
        } catch { await finish("unknown", "provider_error", null, 30); }
        continue;
      }
      const config = rule.data;
      try {
        const evidence = await fake.readAutoDmEvidence(credential, { ...account, kind: job.event_type, subjectRef: job.subject_ref, activityRef: job.activity_ref });
        const matchedPost = config.postRef || job.provider_post_ref;
        const sameTrigger = evidence && (config.trigger === evidence.trigger ||
          (config.trigger === "welcome" && evidence.trigger === "dm" && evidence.firstInbound));
        if (!evidence || !sameTrigger || evidence.targetRef !== job.activity_ref ||
            (evidence.conversationRef === null ? evidence.postRef !== job.subject_ref : evidence.conversationRef !== job.subject_ref) ||
            (config.entryKey && config.entryKey !== evidence.entryKey) ||
            (matchedPost && matchedPost !== evidence.postRef && matchedPost !== job.published_post_ref) ||
            Math.abs(evidence.at.getTime() - new Date(job.occurred_at).getTime()) > 300_000) {
          await finish("skipped", "ineligible"); continue;
        }
        recipient = createHmac("sha256", recipientKey).update(JSON.stringify([job.tenant_id, job.connection_id, evidence.recipientRef])).digest("hex");
        conversation = evidence.conversationRef;
        const matched = matchAutoDm(config.match, evidence.text);
        if (matched === "stop") {
          await withTransaction(pool, (client) =>
            client.query("select public.social_auto_dm_opt_out($1,$2,$3)", [job.tenant_id, job.connection_id, recipient]));
          await finish("skipped", "suppressed");
          continue;
        }
        if (matched !== "matched") { await finish("skipped", "ineligible"); continue; }
        const instant = now();
        const outside = config.hours !== "ignore" && job.timezone && job.hours && !autoDmOpen(instant, { timezone: job.timezone, hours: job.hours });
        if (outside && (config.hours !== "away" || !job.away_template || job.step !== "primary")) {
          await finish("skipped", "outside_hours"); continue;
        }
        if (config.handoffUserId) {
          conversation ??= evidence.postRef;
          await finish("handed_off"); continue;
        }
        const target = conversation ?? evidence.postRef;
        if (!target) { await finish("skipped", "ineligible"); continue; }
        const query: InboxReplyQuery = { ...account, ref: target, kind: conversation ? "dm" : "comment",
          mode: job.step === "public" ? "comment" : conversation ? "message" : "private", targetRef: conversation ? null : evidence.targetRef };
        const eligibility = await fake.inboxReplyEligibility(credential, query);
        const standard = new Date(Math.min(evidence.at.getTime(), new Date(job.occurred_at).getTime()) + (conversation ? 24 : 168) * 3_600_000);
        if (!eligibility.allowed || eligibility.humanAgent || standard <= instant || evidence.at > instant) {
          await finish("skipped", "ineligible"); continue;
        }
        const expiry = eligibility.expiresAt && eligibility.expiresAt < standard ? eligibility.expiresAt : standard;
        const authored = outside ? job.away_template : job.step === "public" ? config.response.publicReply
          : job.step === "followup" ? config.response.followup?.text : config.response.text;
        if (!authored || authored.length > 1_000 || /{{|}}/.test(authored.replace(/{{\s*firstName\s*}}/g, ""))) {
          await finish("skipped", "ineligible"); continue;
        }
        let attachment: InboxMedia | undefined;
        if (job.step === "primary" && config.response.fileId && !outside) {
          const mime = job.file_mime;
          const max = mime === "video/mp4" ? 16_000_000 : 8_000_000;
          if (!eligibility.media || !media || !job.file_id || !job.file_key || !mime || !job.file_size || job.file_size > max
            || !["image/jpeg", "image/png", "video/mp4"].includes(mime)) {
            await finish("skipped", "ineligible"); continue;
          }
          const release = await media(job.file_key, mime);
          const url = new URL(release.url);
          if (url.protocol !== "https:" || url.username || url.password || release.expiresAt <= now()) {
            await finish("queued", "provider_error", null, 30); continue;
          }
          attachment = { type: mime === "video/mp4" ? "video" : "image", url: release.url };
        }
        const rendered = renderAutoDm(authored, evidence.firstName);
        const quickReplies = job.step === "primary" && !outside ? config.response.quickReplies : undefined;
        const requestHash = createHmac("sha256", recipientKey).update(JSON.stringify([
          idempotencyKey, recipient, rendered, attachment ? job.file_id : null, quickReplies,
        ])).digest("hex");
        let state: string;
        if (planEnforcementEnabled()) {
          const checkAndBegin = async (client: Queryable) => {
            await client.query("select pg_advisory_xact_lock(hashtext('ministry_plan_meter'), hashtext($1::text || ':autoDmRuns'))", [job.tenant_id]);
            const { rows: [planStatus] } = await client.query<{ plan: string; staff_override: string | null; exempt: boolean; used: string | number }>(
              "select plan, staff_override, exempt, used from public.ministry_auto_dm_plan_status($1)", [job.tenant_id]);
            if (planStatus && !planStatus.exempt && planStatus.staff_override !== "all_features") {
              const limit = planLimit(planStatus.plan as PlanId, "autoDmRuns");
              if (exceedsLimit(Number(planStatus.used ?? 0), 1, limit)) return "plan_limit";
            }
            const { rows: [begun] } = await client.query<{ state: string }>(
              "select public.social_auto_dm_begin($1,$2,$3,$4,$5,$6,$7,$8,$9) as state",
              [...params, recipient, conversation, expiry, job.policy_revision ?? 0, outside ? "away" : "rule", requestHash]);
            return begun.state;
          };
          state = await withTransaction(pool, checkAndBegin);
          if (state === "plan_limit") { await finish("skipped", "limit"); continue; }
        } else {
          const { rows: [begun] } = await pool.query<{ state: string }>(
            "select public.social_auto_dm_begin($1,$2,$3,$4,$5,$6,$7,$8,$9) as state",
            [...params, recipient, conversation, expiry, job.policy_revision ?? 0, outside ? "away" : "rule", requestHash]);
          state = begun.state;
        }
        if (state !== "dispatch") { await finish("skipped", state); continue; }
        try {
          const sent = await fake.dispatchInboxReply(credential, { ...query, idempotencyKey,
            text: rendered, attachment, quickReplies });
          await finish("sent", null, sent.ref);
        } catch (error) {
          if (error instanceof SocialProviderError && error.code === "RATE_LIMITED")
            await finish("queued", "provider_error", null, Math.max(30, Math.ceil((error.retryAfterMs ?? 0) / 1000)));
          else if (error instanceof SocialProviderError && !error.retryable && error.code !== "CONFLICT") await finish("skipped", "provider_error");
          else await finish("unknown", "provider_error", null, 30);
        }
      } catch (error) {
        if (error instanceof SocialProviderError && error.retryable)
          await finish("queued", "provider_error", null, Math.max(30, Math.ceil((error.retryAfterMs ?? 0) / 1000)));
        else await finish("skipped", "provider_error");
      }
    } catch { result.worker_error = (result.worker_error ?? 0) + 1; }
  }
  return result;
}

/** Preview uses a new, in-process fake. It accepts no connection credential, recipient or storage URL. */
export async function sendSyntheticAutoDmTest(platform: AutoDmPlatform, rule: AutoDmRule, text: string) {
  const fake = new FakeProvider({ permissive: true });
  const id = randomUUID();
  await fake.dispatchInboxReply({ secret: "synthetic-test" }, {
    accountRef: "synthetic-account", platform, ref: "synthetic-recipient", kind: "dm", mode: "message",
    targetRef: null, idempotencyKey: `harvest-auto-dm-test:${id}`,
    text, quickReplies: rule.response.quickReplies,
  });
  return { state: "sent_to_fake" as const, id };
}
