import type { WorkerBindings } from "@/server/worker-settings";

type SecretBinding = { get(): Promise<string> };
export interface ProductionSecretBindings {
  PRODUCTION_AUTH_SECRET_STORE?: SecretBinding;
  PRODUCTION_FILE_GRANT_SECRET_STORE?: SecretBinding;
  PRODUCTION_RESEND_KEY_STORE?: SecretBinding;
}

/** Resolve only the prepared production bindings, for this request. Never mutate the original environment,
 * cache secret values globally, downgrade to a plain secret on lookup failure, or log provider errors. */
export async function resolveProductionSecrets(env: WorkerBindings & ProductionSecretBindings): Promise<WorkerBindings> {
  const { PRODUCTION_AUTH_SECRET_STORE: auth, PRODUCTION_FILE_GRANT_SECRET_STORE: grant, PRODUCTION_RESEND_KEY_STORE: resend } = env;
  if (auth === undefined && grant === undefined && resend === undefined) return env;
  if (env.HARVEST_ENV !== "production" || env.BETTER_AUTH_SECRET !== undefined ||
      env.FILE_GRANT_SECRET !== undefined || env.RESEND_API_KEY !== undefined ||
      typeof auth?.get !== "function" || typeof grant?.get !== "function" || typeof resend?.get !== "function") {
    throw invalid();
  }
  try {
    const [authSecret, grantSecret, resendKey] = await Promise.all([auth.get(), grant.get(), resend.get()]);
    if (typeof authSecret !== "string" || typeof grantSecret !== "string" || typeof resendKey !== "string" ||
        authSecret.trim().length < 32 || grantSecret.trim().length < 32 || authSecret === grantSecret || !resendKey.trim()) throw invalid();
    const bindings = { ...env };
    delete bindings.PRODUCTION_AUTH_SECRET_STORE;
    delete bindings.PRODUCTION_FILE_GRANT_SECRET_STORE;
    delete bindings.PRODUCTION_RESEND_KEY_STORE;
    return { ...bindings, BETTER_AUTH_SECRET: authSecret, FILE_GRANT_SECRET: grantSecret, RESEND_API_KEY: resendKey };
  } catch { throw invalid(); }
}
function invalid() { return new Error("WORKER_CONFIGURATION_INVALID"); }
