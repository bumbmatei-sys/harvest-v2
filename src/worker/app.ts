// CF-07: one Worker for the whole app. The explicit buffered API keeps its tested entry; every other request goes to the
// OpenNext handler inside a request-scoped database and auth context that stays open until the response body has been
// fully sent or cancelled, so streamed pages never touch a closed connection or another request's handle.
import type { readWorkerSettings, WorkerBindings } from "@/server/worker-settings";
import type { ProductionSecretBindings } from "./production-secrets";

type WorkerSettings = ReturnType<typeof readWorkerSettings>;
type Runtime = typeof import("./app-runtime");
// The request runtime (database, auth, schemas, the buffered API routes) loads with the first request, not at Worker
// startup: Cloudflare rejects a version whose startup exceeds its CPU limit. The runtime caches the module after that.
const loadRuntime = (): Promise<Runtime> => import("./app-runtime");

type ExecutionContext = { waitUntil(promise: Promise<unknown>): void };
export type PageHandler = { fetch(request: Request, env: never, ctx: ExecutionContext): Promise<Response> };

/** Calls `done` once, when the body has been read to the end, errors or is cancelled. A body-less response is done at once. */
export function holdUntilDone(response: Response, done: () => void): Response {
  if (!response.body) { done(); return response; }
  const reader = response.body.getReader();
  let finished = false;
  const finish = () => { if (!finished) { finished = true; done(); } };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done: end } = await reader.read();
        if (end) { controller.close(); finish(); } else controller.enqueue(value);
      } catch (error) { controller.error(error); finish(); }
    },
    async cancel(reason) { try { await reader.cancel(reason); } finally { finish(); } },
  });
  return new Response(body, response);
}

/** Tenant pages are never shared-cacheable; public caching needs an explicit policy (PRD section 8). A response that
 * sets a cookie is always private, even if it says public, so the edge can never cache a session cookie. */
export function privatePage(response: Response, noindex = false) {
  const result = new Response(response.body, response);
  const explicitlyPublic = /\bpublic\b/.test(result.headers.get("cache-control") ?? "");
  if (!explicitlyPublic || result.headers.has("set-cookie")) result.headers.set("Cache-Control", "private, no-store");
  // Staging shows every screen, public pages included (founder, 13 Dec 2026), so search engines are told to leave the whole staging site alone.
  if (noindex) result.headers.set("X-Robots-Tag", "noindex, nofollow");
  return result;
}

function signedOut(request: Request) {
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  return new Request(request, { headers });
}

function withScope({ withWorkerRequest, withPageAfterWork }: Runtime, settings: WorkerSettings, request: Request, run: () => Promise<void>) {
  // Work a page queues for after its response (such as "Recently opened") runs once the body has been sent, still inside the database scope.
  return withWorkerRequest({
    APP_HYPERDRIVE: settings.hyperdrive, database: settings.databaseName, BETTER_AUTH_SECRET: settings.authSecret,
    addresses: settings.addresses, AUTH_IP_ADDRESS_HEADERS: "cf-connecting-ip", cookiePrefix: `harvest-${settings.stage}`,
    mail: settings.mail, stagingRealSignInMail: settings.stagingRealSignInMail,
  }, request, () => withPageAfterWork(run));
}

export function createAppWorker(pages: PageHandler) {
  const app = appHandler(pages);
  return {
    async fetch(request: Request, env: WorkerBindings & ProductionSecretBindings, ctx: ExecutionContext) {
      let resolved: WorkerBindings = env;
      try {
        if (env.PRODUCTION_AUTH_SECRET_STORE !== undefined || env.PRODUCTION_FILE_GRANT_SECRET_STORE !== undefined || env.PRODUCTION_RESEND_KEY_STORE !== undefined) {
          resolved = await (await import("./production-secrets")).resolveProductionSecrets(env);
        }
      } catch {
        console.error("worker_configuration_invalid");
        return new Response(null, { status: 503, headers: { "cache-control": "private, no-store" } });
      }
      const response = await app.fetch(request, resolved, ctx);
      if (env.HARVEST_ENV !== "staging") return response;
      const result = new Response(response.body, response);
      result.headers.set("X-Robots-Tag", "noindex, nofollow");
      return result;
    },
  };
}

function appHandler(pages: PageHandler) {
  return {
    async fetch(request: Request, env: WorkerBindings, ctx: ExecutionContext): Promise<Response> {
      // The street map's tile file is public and needs no sign-in, database or request runtime.
      if (new URL(request.url).pathname.startsWith("/map/tiles/")) return (await import("./map-tiles")).serveMapTiles(request, env.MAP_TILES, ctx);
      let runtime: Runtime;
      try { runtime = await loadRuntime(); } catch {
        console.error("worker_runtime_unavailable");
        return new Response(null, { status: 503, headers: { "cache-control": "private, no-store" } });
      }
      const { fetchBufferedApi, isBufferedApiRequest, legacyRedirect, readWorkerSettings, servesRequestOrigin, websiteOrigin, workerSettings } = runtime;
      if (isBufferedApiRequest(request)) return fetchBufferedApi(request, env);
      let settings: WorkerSettings;
      try { settings = readWorkerSettings(env); } catch {
        console.error("worker_configuration_invalid");
        return new Response(null, { status: 503, headers: { "cache-control": "private, no-store" } });
      }
      const redirect = legacyRedirect(request, settings.addresses);
      if (redirect) return redirect;
      if (!servesRequestOrigin(request, settings.addresses)) return new Response(null, { status: 421, headers: { "cache-control": "private, no-store" } });
      // On the website address everyone is signed out: no cookie goes in, none comes out.
      const website = new URL(request.url).origin === websiteOrigin(settings.addresses);
      if (website) request = signedOut(request);
      let release!: () => void;
      const released = new Promise<void>((resolve) => { release = resolve; });
      return new Promise<Response>((resolve, reject) => {
        let answered = false;
        const scope = workerSettings.run(settings, () => withScope(runtime, settings, request, async () => {
          const response = await pages.fetch(request, env as never, ctx);
          answered = true;
          const answer = privatePage(holdUntilDone(response, release), settings.stage === "staging");
          if (website) answer.headers.delete("set-cookie");
          resolve(answer);
          await released;
        }));
        ctx.waitUntil(scope.catch(() => { console.error("worker_page_scope_failed"); }));
        scope.catch((error) => { if (!answered) reject(error); });
      }).catch(() => new Response(null, { status: 503, headers: { "cache-control": "private, no-store" } }));
    },
  };
}
