import { meterIds, type MeterId } from "./plan-catalog";

/**
 * A capacity or paid-only meter refusal: the server answers a create (or any write that would pass a plan limit) with status 403 and
 * `details: { reason: "plan_limit", meter, limit, used? }` or `details: { reason: "plan_feature", meter }` (src/server/plans.ts).
 */
export type PlanLimitRefusal = { meter: MeterId; limit: number; used?: number; reason?: "plan_limit" | "plan_feature" };
/** The window event a limit refusal is announced on; one listener (components/plan/plan-limit-listener.tsx) shows the dialog for every screen. */
export const planLimitEvent = "harvest:plan-limit";

/** The refusal a response body carries, or null for any other body. Reads the body shape only; nothing else in it is trusted. */
export function planLimitFromBody(body: unknown): PlanLimitRefusal | null {
  if (!body || typeof body !== "object" || !("details" in body)) return null;
  const details = (body as { details: unknown }).details;
  if (!details || typeof details !== "object") return null;
  const { reason, meter, limit, used } = details as Record<string, unknown>;
  if (typeof meter !== "string" || !(meterIds as readonly string[]).includes(meter)) return null;
  if (reason === "plan_feature") {
    return { meter: meter as MeterId, limit: 0, reason: "plan_feature" };
  }
  if (reason !== "plan_limit" || typeof limit !== "number" || !Number.isSafeInteger(limit)) return null;
  return { meter: meter as MeterId, limit, ...(typeof used === "number" && Number.isSafeInteger(used) && used >= 0 ? { used } : {}) };
}

/** Same-origin API paths only: the observer never reads another origin's responses. */
export function isSameOriginApiRequest(input: RequestInfo | URL, base: string) {
  try {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, base);
    return url.origin === new URL(base).origin && url.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

const installedFlag = Symbol.for("harvest.planLimitObserver");
type Observed = Window & { [installedFlag]?: true };

/**
 * The one place that sees plan-limit refusals from every screen, so no screen is wired on its own. It wraps `fetch` once: a 403 from a same-origin
 * API path is read from a clone and, when it carries a plan limit, announced on the window. The caller's response goes on untouched; other responses
 * are not read at all.
 */
export function installPlanLimitObserver(target: Window = window) {
  const host = target as Observed;
  if (host[installedFlag]) return;
  host[installedFlag] = true;
  const original = target.fetch.bind(target);
  target.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await original(input, init);
    if (response.status === 403 && isSameOriginApiRequest(input, target.location.href)) {
      response.clone().json().then((body: unknown) => {
        const refusal = planLimitFromBody(body);
        if (refusal) target.dispatchEvent(new CustomEvent(planLimitEvent, { detail: refusal }));
      }, () => undefined);
    }
    return response;
  };
}
