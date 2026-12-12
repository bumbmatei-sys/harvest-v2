// Startup budget for the Cloudflare Worker. Run after scripts/cf-build.sh; needs no Cloudflare credentials.
// Cloudflare refuses a new version whose startup (parsing the main module and evaluating its global scope) exceeds its
// CPU limit (1 s; error 10021). This bundles the Worker with the local config (no upload), profiles its startup locally
// with `wrangler check startup` (workerd on this machine) and fails above the budget. The profile is local, so it is a
// trend guard rather than Cloudflare's exact number: before the split server handler it measured about 1 s here.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const budget = Number(process.env.CF_STARTUP_BUDGET_MS ?? 400);
const runs = 3;
const wrangler = "cloudflare/tooling/node_modules/.bin/wrangler";
const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
const dir = await mkdtemp(join(tmpdir(), "cf-startup-"));
try {
  const bundle = join(dir, "worker.bundle");
  execFileSync(wrangler, ["deploy", "-c", "cloudflare/wrangler.local.json", "--dry-run", "--outfile", bundle], { stdio: ["ignore", "ignore", "inherit"], env });
  const source = await readFile(bundle, "latin1");
  // The server handler must be its own module; if it is back in the main module, startup parses ~40 MB again.
  if (!/form-data; name="server\.mjs"/.test(source)) throw new Error("The Worker bundle has no separate server.mjs module (scripts/cf-split-server.mjs)");
  const active = [];
  for (let run = 0; run < runs; run++) {
    const profile = join(dir, `startup-${run}.cpuprofile`);
    execFileSync(wrangler, ["check", "startup", "--worker", bundle, "--outfile", profile], { stdio: ["ignore", "ignore", "inherit"], env });
    const { nodes, samples, timeDeltas } = JSON.parse(await readFile(profile, "utf8"));
    const idle = new Set(nodes.filter((node) => node.callFrame.functionName === "(idle)").map((node) => node.id));
    active.push(samples.reduce((sum, id, index) => sum + (idle.has(id) ? 0 : timeDeltas[index] ?? 0), 0) / 1000);
  }
  const median = active.sort((a, b) => a - b)[Math.floor(runs / 2)];
  console.log(`Worker startup CPU (local profile, median of ${runs}): ${median.toFixed(0)} ms; budget ${budget} ms; runs ${active.map((ms) => ms.toFixed(0)).join(", ")} ms`);
  if (!(median <= budget)) {
    console.error("Worker startup is over budget. Keep heavy work out of module scope in the Worker entry (load it on first request).");
    process.exitCode = 1;
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
