// Many people at once, local only: the built app with the demo ministry, loaded by 1, 20 and 50 people who each open one main screen after
// another for a while. Reports median, p95 and p99 of the full response, errors, and the most database connections open at once. Also what one
// request for the dock's unread dot costs. One server process on this machine: not a measure of the hosted platform. Output: .next/analyze/load.md.
//
//   npm run build && npx tsx --import ./scripts/server-only-node.mjs tests/perf/measure-load.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startLocalApp } from "./local-app";

const port = Number(process.env.HARVEST_PERF_PORT ?? 3194), probe = Number(process.env.HARVEST_PERF_PROBE_PORT ?? 3195);
const seconds = Number(process.env.HARVEST_PERF_SECONDS ?? 60);
const app = await startLocalApp(port, { HARVEST_PERF_PROBE_PORT: String(probe), NODE_OPTIONS: "--import ./tests/perf/pg-timeline.mjs" });
const out = join(process.cwd(), ".next", "analyze");

async function stop(code: number) { await app.close(); process.exit(code); }
try {
  const signed = await fetch(`${app.base}/api/qa/sign-in`, { method: "POST", headers: { origin: app.base, "content-type": "application/json", "x-qa-preview-token": app.qaToken }, body: JSON.stringify({ email: app.email }) });
  if (signed.status !== 204) throw new Error(`sign-in failed: ${signed.status}`);
  const cookie = signed.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  const paths = ["home", "crm/people", "giving/gifts", "giving/ledger", "campaigns", "calendar", "events", "communities", "crm/tasks", "docs"].map((p) => `/workspaces/${app.tenantId}/${p}`);
  const percentile = (values: number[], share: number) => { const s = [...values].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil(share * s.length) - 1)]) : 0; };

  const lines: string[] = [];
  // The unread request: queries, time and bytes, the second to sixth call.
  const unread: { ms: number; queries: number; bytes: number }[] = [];
  for (let i = 0; i < 6; i++) {
    await fetch(`http://127.0.0.1:${probe}/reset`);
    const started = performance.now();
    const response = await fetch(`${app.base}/api/workspaces/${app.tenantId}/home/unread`, { headers: { cookie } });
    const bytes = (await response.arrayBuffer()).byteLength;
    const ms = performance.now() - started;
    await new Promise((r) => setTimeout(r, 50));
    const queries = ((await (await fetch(`http://127.0.0.1:${probe}/`)).json()) as unknown[]).length;
    if (response.status !== 200) throw new Error(`unread ${response.status}`);
    if (i) unread.push({ ms, queries, bytes });
  }
  // One ministry page by itself: the community's Events tab, which lists the ministry's events.
  const [community] = (await app.database.admin.query<{ slug: string }>("select slug from communities where tenant_id=$1 order by created_at, id limit 1", [app.tenantId])).rows;
  const events: { ms: number; queries: number }[] = [];
  for (let i = 0; i < 6; i++) {
    await fetch(`http://127.0.0.1:${probe}/reset`);
    const started = performance.now();
    const response = await fetch(`${app.base}/communities/${community.slug}/events`, { headers: { cookie }, redirect: "manual" });
    await response.text();
    const ms = performance.now() - started;
    await new Promise((r) => setTimeout(r, 50));
    const queries = ((await (await fetch(`http://127.0.0.1:${probe}/`)).json()) as unknown[]).length;
    if (response.status !== 200) throw new Error(`community events ${response.status}`);
    if (i) events.push({ ms, queries });
  }
  lines.push(`Community events page: median ${percentile(events.map((e) => e.ms), 0.5)} ms, ${events[0].queries} database queries.`, "");
  lines.push(`Unread request: median ${percentile(unread.map((u) => u.ms), 0.5)} ms, ${unread[0].queries} database queries, ${unread[0].bytes} bytes.`, "",
    "| People at once | Requests | Per second | Median ms | p95 ms | p99 ms | Errors | Most database connections |", "|---|---|---|---|---|---|---|---|");

  for (const people of [1, 20, 50]) {
    await fetch(`http://127.0.0.1:${probe}/reset`);
    const times: number[] = [];
    let errors = 0, connections = 0;
    const failures = new Map<string, number>();
    const end = Date.now() + seconds * 1000;
    const watch = setInterval(() => {
      void app.database.admin.query<{ n: number }>("select count(*)::int as n from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()")
        .then(({ rows }) => { connections = Math.max(connections, rows[0].n); }).catch(() => undefined);
    }, 250);
    const started = Date.now();
    await Promise.all(Array.from({ length: people }, async (_, person) => {
      for (let step = person; Date.now() < end; step++) {
        const path = paths[step % paths.length], at = performance.now();
        try {
          const response = await fetch(`${app.base}${path}`, { headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
          const body = await response.text();
          times.push(performance.now() - at);
          // A page that failed while streaming still says 200; the error screen's marker tells.
          if (response.status !== 200 || body.includes("NEXT_HTTP_ERROR_FALLBACK;500")) { errors++; const key = `${response.status} ${path.split("/").slice(3).join("/")}`; failures.set(key, (failures.get(key) ?? 0) + 1); }
        } catch (error) { errors++; const key = `${(error as Error).name} ${path.split("/").slice(3).join("/")}`; failures.set(key, (failures.get(key) ?? 0) + 1); }
      }
    }));
    clearInterval(watch);
    const took = (Date.now() - started) / 1000;
    lines.push(`| ${people} | ${times.length} | ${(times.length / took).toFixed(1)} | ${percentile(times, 0.5)} | ${percentile(times, 0.95)} | ${percentile(times, 0.99)} | ${errors} | ${connections} |`);
    if (failures.size) lines.push("", `${people}: ${[...failures].map(([k, n]) => `${k} x${n}`).join(", ")}`, "");
    console.log(lines.at(-1));
  }
  const server = app.log().split("\n").filter((line) => /error|timeout/i.test(line)).slice(-10);
  if (server.length) lines.push("", "Server log lines with error or timeout:", ...server.map((l) => `    ${l.slice(0, 200)}`));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "load.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  await stop(0);
} catch (error) {
  console.error(error);
  await stop(1);
}
