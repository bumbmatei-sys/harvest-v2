import { maskEmail } from "../lib/newsletter-preference";
import { newsletterUnsubscribeLink, newsletterFileLink } from "../lib/site-address";
import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { renderNewsletter } from "../lib/newsletter-content";
import { automationClickUrl, clickRewriter, linkCollector } from "../lib/newsletter-click-token";
import { newsletterKey, signNewsletterPreference } from "./newsletter-public";
import { requireWorkerRole } from "./worker-role";
import { newsletterOrigin } from "./newsletter-campaigns/access";
import { FakeNewsletterProvider } from "./newsletter-campaigns/fake-provider";
import { newsletterSuppressionKeys } from "./newsletter-campaigns/suppression-keys";
import { newsletterWorkerEnabled, type SendMoment } from "./newsletter-campaigns/worker";
import { installWorkerOpened, releaseWorkerEmail } from "./crm-identifiers";

type Job = { tenant: string; run: string; lease: string };
type Authorized = { attempt: string; email: string; firstName: string; ministryName: string; subject: string; preheader: string | null; content: unknown; images: string[] };
const syntheticSender = "automations@newsletter.example.test";

export const automationsWorkerFlag = "HARVEST_NEWSLETTER_AUTOMATIONS_WORKER_ENABLED";

/** What the tick needs from a database: single statements, and one transaction for the check just before a send. */
export type AutomationsPort = { query: Pool["query"]; transaction: <T>(run: (client: Pick<PoolClient, "query">) => Promise<T>) => Promise<T> };

const poolTransaction = (pool: Pool): AutomationsPort["transaction"] => async (run) => {
  const client = await pool.connect();
  let destroy = false;
  try {
    await client.query("begin");
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => { destroy = true; });
    throw error;
  } finally { client.release(destroy); }
};

/**
 * One tick of the automations worker. Delivery goes through the synthetic provider only (the worker is off unless a development or test flag is set, and
 * never runs in production). Consent is re-checked in the database immediately before every send; a run that fails the check stops without sending.
 */
export async function runNewsletterAutomations(pool: Pool | AutomationsPort, env: NodeJS.ProcessEnv, provider: FakeNewsletterProvider, options: { limit?: number; leaseSeconds?: number } = {}) {
  if (!newsletterWorkerEnabled(env, automationsWorkerFlag) || env.HARVEST_NEWSLETTER_AUTOMATIONS !== "1") return null;
  const key = newsletterKey(env);
  if (!key) throw new Error("NEWSLETTER_CREDENTIAL_UNAVAILABLE");
  const suppressionKeys = newsletterSuppressionKeys(env);
  await requireWorkerRole(pool);
  const origin = newsletterOrigin();
  const { rows: [{ jobs }] } = await pool.query<{ jobs: Job[] }>("select public.newsletter_automation_tick($1,$2) as jobs", [options.limit ?? 50, options.leaseSeconds ?? 120]);
  let sent = 0, stopped = 0, failed = 0;
  for (const job of jobs) {
    const nonce = randomBytes(32).toString("base64url");
    const unsubscribe = newsletterUnsubscribeLink(signNewsletterPreference(key, "list", nonce));
    // The address is released (and its audit row committed) before the transaction that authorizes the send.
    const address = await releaseWorkerEmail(pool, "newsletter_automation_address", [job.tenant, job.run, job.lease]);
    const payload = await ("transaction" in pool ? pool.transaction : poolTransaction(pool))(async (client) => {
      await client.query("select set_config('app.nl_suppression_keys',$1,true) is not null", [suppressionKeys]);
      await installWorkerOpened(client, address);
      await client.query("select set_config('app.newsletter_hint',$1,true) is not null", [maskEmail(address?.normalized ?? "")]);
      return (await client.query<{ payload: Authorized | null }>("select public.newsletter_automation_authorize($1,$2,$3,$4) as payload", [job.tenant, job.run, job.lease, nonce])).rows[0].payload;
    });
    if (!payload) { stopped++; continue; }
    let state: "accepted" | "failed" | "unknown" = "failed", reference: string | null = null;
    let rendered: ReturnType<typeof renderNewsletter> | null = null;
    try {
      const images = new Map(payload.images.map((fileId) => [fileId, newsletterFileLink(job.tenant, fileId)]));
      const context = { preheader: payload.preheader, firstName: payload.firstName, ministryName: payload.ministryName, unsubscribe: unsubscribe.href, images };
      const { rows: [{ moment }] } = await pool.query<{ moment: SendMoment }>("select public.newsletter_send_moment($1,null) as moment", [job.tenant]);
      const dated = { ...context, timeZone: moment.timeZone };
      // Click counting, as for campaigns: a first pass collects the content links (never the unsubscribe link) and the database stores them only while
      // the ministry counts clicks; each listed link is then rewritten to a signed redirect that carries only references. Off, the links stay as written.
      const collector = linkCollector();
      renderNewsletter(payload.content, { ...dated, track: collector.track });
      const { rows: [{ stored }] } = await pool.query<{ stored: { automation: string; links: string[] } | null }>(
        "select public.newsletter_automation_click_links_store($1,$2,$3,$4::text[]) as stored", [job.tenant, job.run, payload.attempt, collector.seen]);
      const attempt = payload.attempt;
      const track = stored ? clickRewriter(stored.links, (link) => automationClickUrl(origin, key, { tenant: job.tenant, automation: stored.automation, attempt, link })) : undefined;
      rendered = renderNewsletter(payload.content, { ...dated, track, clicksCounted: Boolean(track) });
    } catch { state = "failed"; } // nothing reached the provider: a plain failure
    if (rendered) {
      try {
        const status = await provider.submit({ ...rendered, deliveryId: payload.attempt, to: payload.email, from: syntheticSender, replyTo: syntheticSender, subject: payload.subject, preheader: payload.preheader });
        if (status.state === "accepted") { state = "accepted"; reference = status.reference; } else state = status.state;
      } catch { state = "unknown"; } // an exception after the call may follow an acceptance: unknown, never failed, so it is not sent again
    }
    await pool.query("select public.newsletter_automation_finish($1,$2,$3,$4,$5)", [job.tenant, job.run, payload.attempt, state, reference]);
    if (state === "accepted") sent++; else failed++;
  }
  return { claimed: jobs.length, sent, stopped, failed };
}
