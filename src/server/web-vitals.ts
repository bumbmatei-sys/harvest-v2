import { MAX_REPORT_BYTES, cleanRoute, webVitalMetric, webVitalsReport } from "../lib/web-vitals";

// Phase 8 speed measurement. Off unless HARVEST_WEB_VITALS=enabled: the root layout then renders the browser reporter and POST /api/vitals
// accepts its reports. Reports are written to the server log only (one structured line per metric, event "web_vital"; on Cloudflare,
// Workers Logs), with the route pattern (checked again here), device class and app version. This handler reads no cookie, user, ministry,
// IP or database row and keeps nothing else. (On Cloudflare the Worker still opens its usual per-request database connection before any
// route runs, src/worker/app.ts, including for this one; the browser sends one report per page hide.)
export function webVitalsEnabled(env: Record<string, string | undefined> = process.env) {
  return env.HARVEST_WEB_VITALS === "enabled";
}

/** The build the browser reports for: a short commit when the build had one, else "dev". Same pattern the endpoint accepts. */
// The literal `process.env.NEXT_PUBLIC_HARVEST_APP_VERSION` is what next.config.ts's `env` replaces at build time; Next does not copy it into
// process.env at run time, so it must be read exactly like this.
export function appVersion(value: string | undefined = process.env.NEXT_PUBLIC_HARVEST_APP_VERSION) {
  return value && /^[A-Za-z0-9._-]{1,40}$/.test(value) ? value : "dev";
}

const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function receiveWebVitals(request: Request, env: Record<string, string | undefined> = process.env,
  log: (line: Record<string, unknown>) => void = (line) => console.log(line), version: string = appVersion()): Promise<Response> {
  if (!webVitalsEnabled(env)) return empty(404);
  if (request.method !== "POST") return empty(405);
  const type = request.headers.get("content-type") ?? "";
  // sendBeacon sends a Blob with its own type; text/plain is accepted for browsers that drop it.
  if (!/^(application\/json|text\/plain)\b/i.test(type)) return empty(415);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_REPORT_BYTES) return empty(413);
  let text: string;
  try { text = await readLimited(request, MAX_REPORT_BYTES); } catch { return empty(413); }
  let json: unknown;
  try { json = JSON.parse(text); } catch { return empty(400); }
  const parsed = webVitalsReport.safeParse(json);
  if (!parsed.success) return empty(400);
  // The version logged is this server's own build, not the one the browser sends, so nobody can write other words into that field.
  const { device } = parsed.data;
  // One malformed metric is skipped; the rest of the batch still counts.
  const metrics = parsed.data.metrics.flatMap((item) => { const metric = webVitalMetric.safeParse(item); return metric.success ? [metric.data] : []; });
  if (!metrics.length) return empty(400);
  for (const metric of metrics) {
    log({ event: "web_vital", name: metric.name, value: metric.value, rating: metric.rating ?? null, route: cleanRoute(metric.route), navigation: metric.navigation ?? null, device, version });
  }
  return empty(204);
}

async function readLimited(request: Request, limit: number) {
  if (!request.body) return "";
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel().catch(() => undefined); throw new Error("WEB_VITALS_TOO_LARGE"); }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
