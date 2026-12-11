import { readWorkerSiteAddresses, type SiteAddressEnvironment } from "../lib/site-address";
import { sharedScope } from "../lib/shared-scope";
import { runtimeConnectionString } from "../db/request";
import type { FileBucket } from "./storage/r2";
import { hasQaSignInBindings, type QaSignInBindings } from "./qa-sign-in-gate";
import { qaPreviewTokenBinding } from "./qa-preview-gate";
import { crmKeyNames, type CrmKeyEnvironment } from "../lib/crm-key-names";
import { parseSender, readEmailProvider, type MailConfig, type SendEmailBinding } from "./email-provider";

/** HC-DEC5: CRM_CONTACT_KEK_V<n> and CRM_LOOKUP_KEY_V<n>, a separate key purpose from CONTACT_KEK_* (crm-contact-crypto.ts). */
export interface WorkerBindings extends QaSignInBindings, SiteAddressEnvironment, CrmKeyEnvironment {
  HARVEST_ENV?: string;
  BETTER_AUTH_SECRET?: string;
  FILE_GRANT_SECRET?: string;
  CONTACT_KEK_V1?: string;
  CONTACT_KEK_V2?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /** "resend" (default when unset) or "cloudflare"; docs/runbooks/email-sending.md. */
  EMAIL_PROVIDER?: string;
  /** Cloudflare Email Service `send_email` binding; used only when EMAIL_PROVIDER is "cloudflare". */
  SEND_EMAIL?: SendEmailBinding;
  APP_DATABASE_NAME?: string;
  APP_HYPERDRIVE?: { connectionString: string };
  FILES?: FileBucket;
  HARVEST_COMMUNITIES?: string;
  HARVEST_EVENT_CHECKINS?: string;
  FILES_REQUIRE_SCAN_PRIVATE?: string;
  /** QA-2: accepted on a preview, staging or local Worker only, never production; see qa-preview-gate.ts. */
  QA_PREVIEW_TOKEN?: string;
}

export function readWorkerSettings(env: WorkerBindings) {
  const stage = env.HARVEST_ENV;
  if (stage !== "local" && stage !== "preview" && stage !== "staging" && stage !== "production") throw invalid();
  const { BETTER_AUTH_SECRET, FILE_GRANT_SECRET, APP_HYPERDRIVE, FILES, RESEND_API_KEY, EMAIL_FROM } = env;
  if (!BETTER_AUTH_SECRET || !FILE_GRANT_SECRET || !APP_HYPERDRIVE || !FILES ||
      typeof FILES.get !== "function" || typeof FILES.put !== "function" ||
      !EMAIL_FROM?.trim() || !env.APP_DATABASE_NAME ||
      BETTER_AUTH_SECRET.trim().length < 32 || FILE_GRANT_SECRET.trim().length < 32 ||
      BETTER_AUTH_SECRET === FILE_GRANT_SECRET ||
      hasQaSignInBindings(env)) throw invalid();

  // One setting picks the sender. Resend stays the default and the backup, so its key is always required; the
  // Cloudflare path also needs its binding. Production sends through Cloudflare only when EMAIL_PROVIDER says so.
  let mail: MailConfig;
  try {
    parseSender(EMAIL_FROM);
    if (!RESEND_API_KEY?.trim()) throw invalid();
    const provider = readEmailProvider(env.EMAIL_PROVIDER);
    if (provider === "cloudflare" && typeof env.SEND_EMAIL?.send !== "function") throw invalid();
    mail = provider === "cloudflare" ? { provider, binding: env.SEND_EMAIL!, from: EMAIL_FROM }
      : { provider, apiKey: RESEND_API_KEY, from: EMAIL_FROM };
  } catch { throw invalid(); }

  let addresses: ReturnType<typeof readWorkerSiteAddresses>;
  try { addresses = readWorkerSiteAddresses(env, stage); } catch { throw invalid(); }
  const crmKeys = crmKeyNames.map((name) => env[name]).filter((value): value is string => Boolean(value));
  let qaPreviewToken: string | null;
  try { qaPreviewToken = qaPreviewTokenBinding(stage, env, [BETTER_AUTH_SECRET, FILE_GRANT_SECRET, RESEND_API_KEY!, env.CONTACT_KEK_V1, env.CONTACT_KEK_V2, ...crmKeys].filter((value): value is string => Boolean(value))); } catch { throw invalid(); }
  // Separate key purposes: a CRM key may never repeat a Connect staging key.
  const connectKeys = [env.CONTACT_KEK_V1, env.CONTACT_KEK_V2].filter(Boolean).map((value) => value!.toLowerCase());
  if (crmKeys.some((value) => value && connectKeys.includes(value.toLowerCase()))) throw invalid();
  // The binding URL names a generated database; withDb checks APP_DATABASE_NAME against current_database() on every connection.
  try { runtimeConnectionString(APP_HYPERDRIVE.connectionString, "app", "hyperdrive"); } catch { throw invalid(); }

  return {
    stage, addresses, origin: addresses.app, qaPreviewToken, authSecret: BETTER_AUTH_SECRET, grantSecret: FILE_GRANT_SECRET,
    hyperdrive: APP_HYPERDRIVE, databaseName: env.APP_DATABASE_NAME, bucket: FILES, mail,
    contactKeys: stage === "production" ? {} : { CONTACT_KEK_V1: env.CONTACT_KEK_V1, CONTACT_KEK_V2: env.CONTACT_KEK_V2 },
    // Hard-off in production until the Gate 5 activation (security review, recovery rehearsal) is approved.
    crmContactKeys: (stage === "production" ? {} : Object.fromEntries(crmKeyNames.map((name) => [name, env[name]]))) as CrmKeyEnvironment,
    features: { NODE_ENV: stage === "production" ? "production" : "development", HARVEST_COMMUNITIES: env.HARVEST_COMMUNITIES,
      HARVEST_EVENT_CHECKINS: env.HARVEST_EVENT_CHECKINS },
    requirePrivateScan: stage === "production" || (env.FILES_REQUIRE_SCAN_PRIVATE !== undefined && env.FILES_REQUIRE_SCAN_PRIVATE !== "false"),
  };
}
function invalid() { return new Error("WORKER_CONFIGURATION_INVALID"); }

export const workerSettings = sharedScope<ReturnType<typeof readWorkerSettings>>("worker-settings");
