// Speed audit of every page, local only: the built app, made-up data, a database round-trip delay (HARVEST_PERF_DB_MS), and a phone with a
// slower processor on slow 4G. Nothing here touches staging, production or any real account.
//
//   npm run build && HARVEST_PERF_DB_MS=10 npx tsx --import ./scripts/server-only-node.mjs tests/perf/audit.ts
//
// HARVEST_PERF_BIG=1    the big ministry (tests/perf/big-ministry.ts); unset is the small demo ministry.
// AUDIT_PASS            "server" (every page: time, queries, rounds, bytes), "phone" (taps in the emulated phone), or both (default).
// AUDIT_ONLY            a regular expression on the page address pattern, to repeat part of it.
// Output: .next/analyze/audit/<size>-<delay>ms.jsonl (one line per page and pass) and .md (the table). Rerunning replaces lines measured again.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { chromium, devices, type Page } from "playwright";
import { startLocalApp } from "./local-app";

const port = Number(process.env.HARVEST_PERF_PORT ?? 3180), probe = port + 1;
const size = process.env.HARVEST_PERF_BIG === "1" ? "big" : "small", delay = Number(process.env.HARVEST_PERF_DB_MS ?? 0);
const passes = (process.env.AUDIT_PASS ?? "server,phone").split(",");
const only = process.env.AUDIT_ONLY ? new RegExp(process.env.AUDIT_ONLY) : null;
const out = join(process.cwd(), ".next", "analyze", "audit");
const file = join(out, `${size}-${delay}ms.jsonl`);
mkdirSync(out, { recursive: true });

// Every page of the app, from the source tree: none can be left out silently.
const pages = (readdirSync("src/app", { recursive: true }) as string[]).filter((name) => /(^|[/\\])page\.tsx$/.test(name))
  .map((name) => "/" + relative(".", name).split(sep).slice(0, -1).filter((part) => !part.startsWith("(")).join("/")).sort();

const app = await startLocalApp(port, { HARVEST_PERF_PROBE_PORT: String(probe), NODE_OPTIONS: "--import ./tests/perf/pg-timeline.mjs" });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }).catch(async (error) => { await app.close(); throw error; });
async function stop(code: number) { await browser.close(); await app.close(); process.exit(code); }

type Query = { start: number; end: number };
// How many queries waited for another to finish first: the longest run of queries that did not overlap.
const rounds = (queries: Query[]) => { let n = 0, edge = -1; for (const q of [...queries].sort((a, b) => a.end - b.end)) if (q.start >= edge) { n++; edge = q.end; } return n; };
const resetProbe = () => fetch(`http://127.0.0.1:${probe}/reset`);
const readProbe = async () => (await (await fetch(`http://127.0.0.1:${probe}/`)).json()) as Query[];
const record = (row: Record<string, unknown>) => { appendFileSync(file, JSON.stringify(row) + "\n"); console.log(JSON.stringify(row)); };

try {
  const { database, ownerId, tenantId } = app;
  await database.admin.query("insert into user_profiles (user_id, onboarding_skipped_at) values ($1, now()) on conflict (user_id) do update set onboarding_skipped_at = now()", [ownerId]);
  const one = async (sql: string, values: unknown[] = []) => ((await database.admin.query(sql, values)).rows[0] as Record<string, string> | undefined);
  const id = async (sql: string, values: unknown[] = [tenantId]) => (await one(sql, values))?.id;

  const community = await one("select id, slug from communities where tenant_id=$1 order by created_at, id limit 1", [tenantId]);
  const campaign = await id("select id from campaigns where tenant_id=$1 order by created_at limit 1");
  const values: Record<string, string | undefined> = {
    tenantId, communityId: community?.id, campaignId: campaign,
    contactId: await id("select id from contacts where tenant_id=$1 order by name limit 1"),
    companyId: await id("select id from companies where tenant_id=$1 limit 1"),
    eventId: await id("select id from events where tenant_id=$1 order by starts_at desc limit 1"),
    fundraisingId: await id("select id from fundraising_campaigns where tenant_id=$1 limit 1"),
    entryId: await id("select id from giving_ledger_entries where tenant_id=$1 limit 1"),
    pipelineId: await id("select id from crm_pipelines where tenant_id=$1 limit 1"),
    dealId: await id("select id from opportunities where tenant_id=$1 limit 1"),
    docId: await id("select id from docs where tenant_id=$1 limit 1"),
    userId: community ? await id("select user_id as id from community_memberships where community_id=$1 limit 1", [community.id]) : undefined,
    postId: community ? await id("select id from community_posts where community_id=$1 order by created_at desc limit 1", [community.id]) : undefined,
    year: "2027", document: "privacy", tab: "events",
  };
  const address = (pattern: string) => {
    let missing = "";
    const path = pattern.replace(/\/\[\[\.\.\.[^\]]+\]\]/g, pattern.includes("joined") ? "/forum" : "").replace(/\[([^\]]+)\]/g, (_, name: string) => {
      // "[slug]" means a different record in each part of the app; only the community's is made here.
      const value = name === "slug" ? (/communities/.test(pattern) ? community?.slug : undefined) : name === "postId" && pattern.includes("/blog/") ? undefined : values[name];
      if (!value) missing ||= name;
      return value ?? "";
    });
    return missing ? { missing } : { path };
  };

  const signedIn = await browser.newContext({ baseURL: app.base });
  const signed = await signedIn.request.post("/api/qa/sign-in", { headers: { origin: app.base, "content-type": "application/json", "x-qa-preview-token": app.qaToken }, data: { email: app.email } });
  if (signed.status() !== 204) throw new Error(`sign-in failed: ${signed.status()}\n${app.log()}`);
  const state = await signedIn.storageState();
  await signedIn.close();
  const cookie = state.cookies.map((c) => `${c.name}=${c.value}`).join("; ");

  // The order of the sweep: the places people open most come first, so a partial table is already useful.
  const first = [/^\/workspaces\/\[tenantId\]\/(home|crm\/people|social\/inbox|mail|calendar|events|giving\/gifts|giving\/fundraising|campaigns|communities|crm\/tasks|docs|files|store|social\/dashboard|newsletter\/dashboard|settings|link-in-bio|products|courses|volunteers|services|giving\/ledger|content)$/,
    /^\/(account\/(welcome|communities|events|notes|learning|churches|profile|notifications)|bible|discover)$/, /^\/communities\/\[slug\]\/((\(member\)\/)?(home|forum|events|members|classroom|about)|chat|messages)$/,
    /^\/workspaces\/.*(\[contactId\]|\[eventId\]|\[campaignId\]|\[docId\]|new|edit|compose)/];
  const rank = (pattern: string) => { const at = first.findIndex((re) => re.test(pattern)); return at < 0 ? first.length : at; };
  const wanted = pages.filter((p) => !only || only.test(p)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const opens = new Map<string, string>();

  if (passes.includes("server")) for (const pattern of wanted) {
    const at = address(pattern);
    if (!at.path) { record({ pass: "server", pattern, skipped: `no made-up record for [${at.missing}]` }); continue; }
    try {
      await resetProbe();
      const started = performance.now();
      const response = await fetch(app.base + at.path, { headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
      const ttfb = performance.now() - started;
      const body = await response.text(), ms = performance.now() - started;
      await new Promise((r) => setTimeout(r, 60));
      const queries = await readProbe();
      const redirect = response.status >= 300 && response.status < 400 ? response.headers.get("location") : /NEXT_REDIRECT;\w+;([^;"\\]+)/.exec(body)?.[1];
      const failed = response.status >= 400 ? `status ${response.status}` : /NEXT_HTTP_ERROR_FALLBACK;(\d+)/.test(body) ? `screen ${/NEXT_HTTP_ERROR_FALLBACK;(\d+)/.exec(body)![1]}` : null;
      if (!redirect && !failed) opens.set(pattern, at.path);
      record({ pass: "server", pattern, ttfb: Math.round(ttfb), ms: Math.round(ms), queries: queries.length, rounds: rounds(queries), kB: Math.round(body.length / 1024), ...(redirect ? { redirect: redirect.replace(/[0-9a-f-]{36}/g, ":id") } : {}), ...(failed ? { skipped: failed } : {}) });
    } catch (error) { record({ pass: "server", pattern, skipped: (error as Error).message.slice(0, 120) }); }
  }

  if (passes.includes("phone")) {
    const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: app.base, storageState: state, serviceWorkers: "block" });
    await context.addInitScript("globalThis.__name = (value) => value;");
    await context.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      let pending = 0;
      const original = window.fetch;
      window.fetch = (...args) => { const url = String(args[0] instanceof Request ? args[0].url : args[0]); if (/unread|stream|heartbeat|presence/.test(url)) return original(...args); pending++; return original(...args).finally(() => { pending--; }); };
      const long: number[] = [];
      new PerformanceObserver((list) => { for (const entry of list.getEntries()) long.push(entry.duration); }).observe({ type: "longtask", buffered: false } as PerformanceObserverInit);
      const waiting = () => [...document.querySelectorAll('[data-slot="skeleton"], .animate-pulse, [aria-busy="true"]')].some((node) => (node as HTMLElement).offsetParent !== null);
      // Arms a measurement; the clock starts at the finger going down, or at start() for a page no visible link leads to.
      w.__arm = (from: string) => {
        let t0 = 0, reaction = 0, since = 0;
        const observer = new MutationObserver(() => { if (t0 && !reaction) requestAnimationFrame((t) => { reaction ||= Math.max(1, t - t0); }); });
        observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
        const down = () => { t0 ||= performance.now(); long.length = 0; };
        addEventListener("pointerdown", down, { capture: true, once: true });
        w.__start = down;
        w.__result = new Promise((resolve) => {
          const tick = () => {
            const now = performance.now();
            const ready = t0 && location.pathname !== from && !pending && !waiting() && document.querySelector("main, #main-content");
            since = ready ? since || now : 0;
            if (since && now - since > 500 || t0 && now - t0 > 25_000) {
              observer.disconnect();
              resolve({ reaction: Math.round(reaction), content: since ? Math.round(since - t0) : null, longest: Math.round(Math.max(0, ...long)), blocked: Math.round(long.reduce((a, b) => a + Math.max(0, b - 50), 0)), at: location.pathname });
            } else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      };
    });
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send("Network.enable");
    let bytes = 0;
    session.on("Network.loadingFinished", (event: { encodedDataLength: number }) => { bytes += event.encodedDataLength; });
    await session.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const idle = async (p: Page) => { await p.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined); await p.waitForTimeout(300); };
    type Timing = { reaction: number; content: number | null; longest: number; blocked: number; at: string };
    const ministry = `/workspaces/${tenantId}/home`;
    const baseFor = (path: string) => path.startsWith("/workspaces/") ? ministry : /^\/(account|bible|discover|courses|products)/.test(path) ? "/account/welcome" : community && path.startsWith("/communities/") ? `/communities/${community.slug}/forum` : null;

    async function navigate(from: string, to: string) {
      await page.evaluate((f) => (window as unknown as { __arm(from: string): void }).__arm(f), from);
      const link = page.locator(`a[href="${to}"]:visible`).first();
      const tapped = await link.isVisible() && await link.tap({ timeout: 2_000, noWaitAfter: true }).then(() => true, () => false);
      if (!tapped) await page.evaluate((target) => { const w = window as unknown as { __start(): void; next: { router: { push(url: string): void } } }; w.__start(); w.next.router.push(target); }, to);
      return { tapped, ...(await page.evaluate(() => (window as unknown as { __result: Promise<Timing> }).__result)) };
    }
    async function back(from: string) {
      await page.evaluate((f) => { (window as unknown as { __arm(from: string): void }).__arm(f); (window as unknown as { __start(): void }).__start(); history.back(); }, from);
      return page.evaluate(() => (window as unknown as { __result: Promise<Timing> }).__result);
    }

    for (const pattern of wanted) {
      const at = address(pattern);
      if (!at.path || (passes.includes("server") && !opens.has(pattern))) continue;
      const path = at.path, base = baseFor(path);
      try {
        // Cold: nothing in the browser's cache.
        await session.send("Network.setCacheDisabled", { cacheDisabled: true });
        bytes = 0; await resetProbe();
        const started = Date.now();
        await page.goto(path, { waitUntil: "load", timeout: 60_000 });
        await page.waitForFunction(() => !document.querySelector('[data-slot="skeleton"], .animate-pulse'), undefined, { timeout: 20_000 }).catch(() => undefined);
        const cold = Date.now() - started;
        await idle(page);
        const landed = new URL(page.url()).pathname;
        const row: Record<string, unknown> = { pass: "phone", pattern, cold, coldKB: Math.round(bytes / 1024) };
        if (landed !== path) row.redirect = landed.replace(/[0-9a-f-]{36}/g, ":id");
        else if (base && base !== path) {
          await session.send("Network.setCacheDisabled", { cacheDisabled: false });
          await page.goto(base, { waitUntil: "load" }); await idle(page);
          bytes = 0; await resetProbe();
          const tap = await navigate(base, path);
          await idle(page);
          const queries = await readProbe();
          Object.assign(row, { from: base.split("/").pop(), tapped: tap.tapped, reaction: tap.tapped ? tap.reaction : null, content: tap.content, longest: tap.longest, blocked: tap.blocked, kB: Math.round(bytes / 1024), queries: queries.length, rounds: rounds(queries) });
          if (tap.at === path) {
            const returned = await back(path); await idle(page);
            row.back = returned.content;
            bytes = 0;
            const again = await navigate(returned.at, path);
            Object.assign(row, { again: again.content, againKB: Math.round(bytes / 1024) });
          }
        }
        record(row);
      } catch (error) { record({ pass: "phone", pattern, skipped: (error as Error).message.replace(/\s+/g, " ").slice(0, 160) }); await page.goto("about:blank").catch(() => undefined); }
    }
    await context.close();
  }
  await stop(0);
} catch (error) {
  console.error(error, app.log());
  await stop(1);
}
