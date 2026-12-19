// U01-06 measurement, local only: the server reads behind the campaign draft page (the page the type picker opens), one after another (before) and
// started together (after), as the page code was and is. Every read is the real server function with its own access-checked transaction.
//
//   TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5499/harvest_test npx tsx --import ./scripts/server-only-node.mjs tests/perf/campaign-draft-page.ts
//
// Each database statement is held for HARVEST_PERF_LATENCY_MS (default 0 and 30) before it runs, standing in for the network distance staging adds per
// round trip (this machine's database is local). The pool has up to three connections, as a Cloudflare request does (src/db/request.ts). Synthetic data.
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../src/db/schema";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createDraft, getDraft } from "../../src/server/campaign-wizard";
import { getWorkspace } from "../../src/server/workspaces";
import { listWizardMembers } from "../../src/server/campaign-wizard-members";

const runs = Number(process.env.HARVEST_PERF_RUNS ?? 15);
const latencies = (process.env.HARVEST_PERF_LATENCY_MS ?? "0,30").split(",").map(Number);
const f = await testDatabase({ migrationOwner: true });
await f.db.insert(users).values({ id: "perf-owner", name: "Perf Owner", email: "perf-owner@example.test", emailVerified: true });
const { tenantId } = await createWorkspace(f.db, "perf-owner", "Perf Ministry");
const { draft } = await createDraft(f.db, "perf-owner", tenantId, { type: "conference" }, `perf-${randomUUID()}`);

const pg = createRequire(`${process.cwd()}/package.json`)("pg");
let latency = 0, queries = 0;
const original = pg.Client.prototype.query;
pg.Client.prototype.query = function query(...args: unknown[]) {
  queries++;
  if (!latency) return original.apply(this, args);
  // pg answers through a callback when one is passed, else with a promise; hold the statement first either way.
  if (typeof args[args.length - 1] === "function") { setTimeout(() => original.apply(this, args), latency); return undefined; }
  return new Promise((resolve, reject) => setTimeout(() => { const result = original.apply(this, args) as Promise<unknown> | undefined; (result ?? Promise.resolve()).then(resolve, reject); }, latency));
};
const pool = new Pool({ connectionString: f.appURL, max: 3 });
const db = drizzle(pool, { schema });
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const denied = () => null;

const sequential = async () => {
  const workspace = await getWorkspace(db, "perf-owner", tenantId).catch(denied);
  const row = workspace ? await getDraft(db, "perf-owner", tenantId, draft.id).catch(denied) : null;
  const people = (await listWizardMembers(db, "perf-owner", tenantId).catch(denied)) ?? [];
  return [workspace, row, people];
};
const together = async () => Promise.all([
  getWorkspace(db, "perf-owner", tenantId).catch(denied), getDraft(db, "perf-owner", tenantId, draft.id).catch(denied), listWizardMembers(db, "perf-owner", tenantId).catch(denied),
]);

console.log(`| Simulated delay per statement | Reads in a row (median of ${runs}) | Reads together (median of ${runs}) | Statements per page |\n| --- | ---: | ---: | ---: |`);
for (const ms of latencies) {
  latency = ms;
  const timings: Record<string, number[]> = { sequential: [], together: [] };
  let statements = 0;
  for (let run = 0; run < runs + 1; run++) for (const [name, work] of [["sequential", sequential], ["together", together]] as const) {
    queries = 0; const start = performance.now(); await work(); const took = performance.now() - start;
    if (run > 0) timings[name].push(took); statements = queries;
  }
  console.log(`| ${ms} ms | ${median(timings.sequential).toFixed(0)} ms | ${median(timings.together).toFixed(0)} ms | ${statements} |`);
}
await pool.end();
await f.close();
