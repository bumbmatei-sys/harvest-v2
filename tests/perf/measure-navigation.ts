// Phase 8 speed measurement, local only: what the server does each time a ministry section opens.
//
//   npm run perf:bundles             (first: a production build in .next)
//   npm run perf:navigation          then this, against that build
//
// Starts a disposable local Postgres (the browser tests' embedded database, migrated), seeds the demo ministry for a synthetic account,
// runs `next start` on the built app with tests/perf/pg-timeline.mjs loaded, signs in with the local test shortcut, and requests every
// section page the owner sees, twice per kind:
//   - "document": a full page load (what a refresh or a first visit does);
//   - "section change": the request the browser makes on an in-app link (RSC payload, with the router state of the ministry home page),
//     so the shared layouts above the page are skipped exactly as in the app.
// For each it records the server time to first byte and to the end of the stream, the number of database queries, and how many of them
// ran one after another ("rounds": queries that could not overlap). On Cloudflare every query of a request runs on one connection, one after
// another, so the query count is the number of database round trips there; this machine's database is local, so its times show server work
// and query count, not the network distance staging adds per round trip. Output: .next/analyze/navigation.json and navigation.md.
// Nothing here touches staging, production or any real account.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testDatabase } from "../database";
import { storageMock } from "../storage-mock";
import { seedDemoMinistry } from "../../scripts/demo-ministry-data";
import { resolveNavigation, resolvePhoneNavigation, type NavFeature } from "../../src/lib/navigation";

const port = Number(process.env.HARVEST_PERF_PORT ?? 3190), probe = Number(process.env.HARVEST_PERF_PROBE_PORT ?? 3191);
const runs = Number(process.env.HARVEST_PERF_RUNS ?? 5);
const base = `http://127.0.0.1:${port}`;
const out = join(process.cwd(), ".next", "analyze");
type Query = { start: number; end: number; sql: string };

// Without TEST_DATABASE_URL this starts the browser tests' embedded Postgres; with it (a local harvest_test* admin URL), that server is used.
const database = await testDatabase();
const storage = await storageMock();
const authSecret = randomBytes(48).toString("base64url"), qaToken = randomBytes(32).toString("hex");
// The same module switches the browser tests turn on, so every section the registry offers is reachable.
const flags = {
  HARVEST_CONNECT_INTAKE: "synthetic", HARVEST_CONNECT_TEST_KEY: randomBytes(32).toString("hex"),
  HARVEST_CRM_FORMS: "synthetic", HARVEST_CRM_FORMS_TEST_KEY: randomBytes(32).toString("hex"),
  HARVEST_LINK_IN_BIO_MESSAGES: "synthetic", HARVEST_LINK_IN_BIO_MESSAGES_TEST_KEY: randomBytes(32).toString("hex"),
  HARVEST_NEWSLETTER_AUTOMATIONS: "1", HARVEST_EVENT_CHECKINS: "1", HARVEST_CHURCH_REFERRALS: "synthetic",
  HARVEST_NEWSLETTER_TOKEN_KEY: randomBytes(32).toString("hex"),
  // CRM contact details are stored only sealed: random, local-only keys shared by the seed (this process) and the server.
  CRM_CONTACT_KEK_V1: randomBytes(32).toString("hex"), CRM_LOOKUP_KEY_V1: randomBytes(32).toString("hex"), HARVEST_NEWSLETTER_SUPPRESSION_KEYS: JSON.stringify([randomBytes(32).toString("hex")]),
};
// Built from an allowlist, so no provider key or other secret from the developer's shell reaches this local server.
const passThrough = Object.fromEntries(["PATH", "HOME", "TMPDIR", "LANG", "TZ"].flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]]]));
// NODE_ENV=test is what the local test sign-in shortcut requires; it serves the same optimized build (as the browser tests' production mode does).
const env: NodeJS.ProcessEnv = {
  ...passThrough, ...flags, NODE_ENV: "test", HARVEST_ENV: "test", NEXT_TELEMETRY_DISABLED: "1",
  DATABASE_URL: database.appURL, DATABASE_URL_UNPOOLED: "", BETTER_AUTH_SECRET: authSecret, BETTER_AUTH_URL: base, QA_PREVIEW_TOKEN: qaToken,
  RESEND_API_KEY: "re_perf_mock_only", EMAIL_FROM: "Harvest <test@example.invalid>",
  LIVE_PRAYER_KEK_V1: randomBytes(32).toString("hex"),
  FILE_GRANT_SECRET: randomBytes(32).toString("hex"), FILES_REQUIRE_SCAN_PRIVATE: "false",
  S3_ENDPOINT: storage.config.endpoint, S3_BUCKET: storage.config.bucket, S3_REGION: storage.config.region,
  S3_ACCESS_KEY_ID: storage.config.accessKeyId, S3_SECRET_ACCESS_KEY: storage.config.secretAccessKey,
  HARVEST_PERF_PROBE_PORT: String(probe), NODE_OPTIONS: "--import ./tests/perf/pg-timeline.mjs",
};
for (const [key, value] of Object.entries(flags)) process.env[key] = value;

const email = `perf-${randomUUID()}@example.invalid`, ownerId = randomUUID();
await database.admin.query("insert into users (id, name, email, email_verified) values ($1, 'Perf Sample 01', $2, true)", [ownerId, email]);
const seeded = await seedDemoMinistry(database.db, ownerId, { admin: database.admin });
const tenantId = seeded.tenantId;
// The editors the founder opens from a list (not in the sidebar): a community's editor, an article's editor and a new course.
const [community] = (await database.admin.query<{ id: string; slug: string }>("select id, slug from communities where tenant_id=$1 order by created_at, id limit 1", [tenantId])).rows;
const { createBlogPost } = await import("../../src/server/blog");
const article = await createBlogPost(database.db, ownerId, tenantId).catch(() => null);
const editors = [...(community ? [`/workspaces/${tenantId}/communities/${community.id}/edit`] : []),
  ...(article ? [`/workspaces/${tenantId}/blog/${article.id}`] : []), `/workspaces/${tenantId}/products/new/course`,
  // Sections the founder found slow on 14 Dec that this feature list leaves out of the sidebar.
  ...["discover", "courses", "mail", "giving/ledger", "social/accounts", "newsletter/automations"].map((section) => `/workspaces/${tenantId}/${section}`)];
// Outside the ministry app (founder, 14 Dec: communities and the free app are slow): the community's own member screens, the ministry's Joined view
// of it, and the free app's main pages.
const outside = [...(community ? [...["forum", "chat", "events", "members", "messages", "about"].map((section) => `/communities/${community.slug}/${section}`),
  `/workspaces/${tenantId}/communities/joined/${community.slug}/forum`] : []),
  "/account/welcome", "/account/communities", "/account/learning", "/discover", "/coming-soon/events"];

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env, stdio: ["ignore", "pipe", "pipe"] });
let serverLog = "";
server.stdout?.on("data", (chunk: Buffer) => { serverLog += chunk; });
server.stderr?.on("data", (chunk: Buffer) => { serverLog += chunk; });
async function stop(code: number) {
  server.kill("SIGTERM");
  await storage.close(); await database.close();
  process.exit(code);
}
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/sign-in`)).ok) break; } catch { /* not up yet */ }
    if (i > 120) throw new Error(`server did not start:\n${serverLog.slice(-2000)}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const signed = await fetch(`${base}/api/qa/sign-in`, { method: "POST", headers: { origin: base, "content-type": "application/json", "x-qa-preview-token": qaToken }, body: JSON.stringify({ email }) });
  if (signed.status !== 204) throw new Error(`sign-in failed: ${signed.status}\n${serverLog.slice(-2000)}`);
  const cookie = signed.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");

  const features = (process.env.HARVEST_PERF_FEATURES ?? "communities,catalog,events,social,office,newsletter,newsletterAutomations,docs,linkInBio,blog,giving,fundraising,discover").split(",") as NavFeature[];
  const viewer = { tenantId, role: "owner", audience: "church" as const, pathname: `/workspaces/${tenantId}/home`, features };
  const sidebar = resolveNavigation(viewer).flatMap((group) => group.items.map((item) => item.href));
  const phone = resolvePhoneNavigation(viewer).tabs.flatMap((tab) => tab.sections.map((section) => section.href));
  const resetProbe = () => fetch(`http://127.0.0.1:${probe}/reset`);
  const readProbe = async () => (await (await fetch(`http://127.0.0.1:${probe}/`)).json()) as Query[];
  /** Queries that had to wait for an earlier one to finish: a new round starts when a query begins after every earlier query ended. */
  const rounds = (queries: Query[]) => {
    let count = 0, edge = -Infinity;
    for (const query of [...queries].sort((a, b) => a.start - b.start)) { if (query.start >= edge) count++; edge = Math.max(edge, query.end); }
    return count;
  };
  // Create campaign: the type pick makes a draft (one API call), then the wizard page opens for it. Time that call and measure the wizard page too.
  await resetProbe();
  const draftStarted = performance.now();
  const draftResponse = await fetch(`${base}/api/workspaces/${tenantId}/campaigns/drafts`, { method: "POST",
    headers: { cookie, origin: base, "content-type": "application/json", "idempotency-key": `perf-${randomUUID()}` }, body: JSON.stringify({ type: "local_outreach" }) });
  const draftCallMs = Math.round(performance.now() - draftStarted);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const draftQueries = (await readProbe()).length;
  const draftId = draftResponse.ok ? ((await draftResponse.json()) as { id?: string }).id : undefined;
  if (!draftId) console.log("draft create failed", draftResponse.status, (await draftResponse.text()).slice(0, 200));
  const only = process.env.HARVEST_PERF_ONLY ? new RegExp(process.env.HARVEST_PERF_ONLY) : null;
  const hrefs = [...new Set([...[...sidebar, ...phone, `/workspaces/${tenantId}/campaigns/new`, ...editors, ...(draftId ? [`/workspaces/${tenantId}/campaigns/drafts/${draftId}`] : [])].filter((href) => href.startsWith(`/workspaces/${tenantId}`)), ...outside])].filter((href) => !only || only.test(href));

  // The router state the browser sends from the ministry home page: the root, /workspaces and /workspaces/[tenantId] layouts are already on screen.
  // Home itself is measured as a change from the Ministry page, so its section change is not a request for the page already on screen.
  const treeFrom = (section: string) => ["", { children: ["workspaces", { children: [["tenantId", tenantId, "d", null], { children: [section, { children: ["__PAGE__", {}, null, null, 0] }, null, null, 0] }, null, null, 0] }, null, null, 0] }, null, null, 1];
  async function measure(href: string, kind: "document" | "section") {
    await resetProbe();
    const headers: Record<string, string> = { cookie };
    // Outside the ministry app the change comes from another part of the app: only the root layout is on screen.
    const tree = href.startsWith("/workspaces/") ? treeFrom(/\/home$/.test(href) ? "church-profile" : "home") : ["", { children: ["__PAGE__", {}, null, null, 0] }, null, null, 1];
    if (kind === "section") Object.assign(headers, { rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(tree)), "next-url": href });
    // The browser adds an `_rsc` cache key computed from these headers; the server answers a request without it with a redirect to the right one.
    let url = `${base}${href}`;
    if (kind === "section") {
      const probeKey = await fetch(url, { headers, redirect: "manual" });
      const location = probeKey.headers.get("location");
      if (probeKey.status === 307 && location?.includes("_rsc=")) url = new URL(location, base).toString();
      await probeKey.body?.cancel();
      await resetProbe();
    }
    const started = performance.now();
    const response = await fetch(url, { headers, redirect: "manual" });
    if (process.env.HARVEST_PERF_DEBUG && response.status !== 200) console.log(kind, href.replace(tenantId, "[tenantId]"), response.status, response.headers.get("location")?.replace(tenantId, "[tenantId]"));
    const reader = response.body?.getReader();
    let first = 0, bytes = 0;
    const parts: Uint8Array[] = [];
    if (reader) for (;;) { const { value, done } = await reader.read(); if (done) break; if (!first) first = performance.now(); bytes += value.byteLength; parts.push(value); }
    const ended = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const queries = await readProbe();
    const body = Buffer.concat(parts).toString("utf8");
    return { body, status: response.status, ttfb: (first || ended) - started, total: ended - started, bytes, queries: queries.length, rounds: rounds(queries),
      transactions: queries.filter((query) => /^begin\b/i.test(query.sql)).length, sql: queries.map((query) => `${Math.round(query.end - query.start)} ms ${query.sql}`) };
  }
  const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const href of hrefs) {
    const route = href.replace(tenantId, "[tenantId]").replace(community ? `/${community.slug}/` : "\u0000", "/[slug]/").replace(draftId ?? "\u0000", "[draftId]").replace(community?.id ?? "\u0000", "[communityId]").replace(article?.id ?? "\u0000", "[postId]");
    const entry: Record<string, unknown> = { route };
    for (const kind of ["document", "section"] as const) {
      await measure(href, kind); // warm the route once
      const samples = [];
      for (let i = 0; i < runs; i++) samples.push(await measure(href, kind));
      const last = samples[samples.length - 1];
      if (kind === "document" && /\/home$/.test(href)) writeFileSync(join(out, "sample-home.html"), last.body.replaceAll(tenantId, "[tenantId]"));
      entry[kind] = { status: last.status, ttfbMs: Math.round(median(samples.map((s) => s.ttfb))), totalMs: Math.round(median(samples.map((s) => s.total))), kb: Math.round(last.bytes / 102.4) / 10,
        queries: last.queries, rounds: last.rounds, transactions: last.transactions, sql: last.sql };
    }
    results.push(entry);
    console.log(route, JSON.stringify({ document: { ...(entry.document as object), sql: undefined }, section: { ...(entry.section as object), sql: undefined } }));
  }
  writeFileSync(join(out, "navigation.json"), JSON.stringify({ measuredAt: new Date().toISOString(), runs, draftCall: { ms: draftCallMs, queries: draftQueries }, seeded: { ...seeded, tenantId: "[tenantId]" }, results }, null, 2));
  type Row = { status: number; ttfbMs: number; totalMs: number; kb: number; queries: number; rounds: number; transactions: number };
  const lines = ["| Route | Section change: queries | rounds | transactions | server ms | kB | Full load: queries | server ms |", "|---|---|---|---|---|---|---|---|",
    ...results.map((item) => { const s = item.section as Row, d = item.document as Row;
      return `| \`${item.route}\`${s.status !== 200 ? ` (${s.status})` : ""} | ${s.queries} | ${s.rounds} | ${s.transactions} | ${s.totalMs} | ${s.kb} | ${d.queries} | ${d.totalMs} |`; })];
  writeFileSync(join(out, "navigation.md"), lines.join("\n") + "\n");
  console.log(`perf:navigation: ${results.length} routes. Report: .next/analyze/navigation.md`);
  await stop(0);
} catch (error) {
  console.error(error);
  await stop(1);
}
