// Startup and size budgets for the Cloudflare Worker. Run after scripts/cf-build.sh; needs no Cloudflare credentials.
// Size: Cloudflare's limit is 64 MiB for the whole upload before compression, on every plan (read 25 Dec 2026; the earlier 10 MB compressed limit is
// gone: https://developers.cloudflare.com/workers/platform/limits/). This reads Wrangler's own "Total Upload" for the bundle and fails above
// CF_UPLOAD_BUDGET_MIB (default 50 MiB), leaving room before the hard limit. The compressed size is printed only.
// Cloudflare refuses a new version whose startup (parsing the main module and evaluating its global scope) exceeds its
// CPU limit (1 s; error 10021). This bundles the Worker with the local config (no upload), profiles its startup locally
// with `wrangler check startup` (workerd on this machine) and fails above the budget. The profile is local, so it is a
// trend guard rather than Cloudflare's exact number: before the split server handler it measured about 1 s here.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const budget = Number(process.env.CF_STARTUP_BUDGET_MS ?? 400);
const uploadBudgetMiB = Number(process.env.CF_UPLOAD_BUDGET_MIB ?? 50);
// The whole server module (server.mjs) is what a fresh Worker copy loads on its first request; startup below only profiles the small main module, so it
// cannot see this file grow. The budget is about how long that first visitor waits, not a Cloudflare limit. Measured on one machine
// (docs/performance/2026-12-25-build-memory.md), first request in ms, the middle of three rounds:
//   25.5 MiB (19 December) 1414
//   26.8 MiB (25 December) 1586
//   32.0 MiB (with filler) 1904
// When it reaches 30 MiB, look at what was added; do not raise this again.
const serverBudgetMiB = Number(process.env.CF_SERVER_BUDGET_MIB ?? 30);
// `ui-rework` at 6435e84f, 25 December 2026. Every run prints the difference, so growth is seen before it reaches the budget.
const serverReferenceMiB = 26.8;
const runs = 3;
const wrangler = "cloudflare/tooling/node_modules/.bin/wrangler";
const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };
const dir = await mkdtemp(join(tmpdir(), "cf-startup-"));
try {
  const bundle = join(dir, "worker.bundle");
  const output = execFileSync(wrangler, ["deploy", "-c", "cloudflare/wrangler.local.json", "--dry-run", "--outfile", bundle], { stdio: ["ignore", "pipe", "inherit"], env, encoding: "utf8" });
  const total = /Total Upload: ([\d.]+) KiB \/ gzip: ([\d.]+) KiB/.exec(output);
  const uploadMiB = Number(total?.[1]) / 1024;
  if (!Number.isFinite(uploadMiB)) throw new Error("Wrangler did not report the upload size");
  console.log(`Worker upload: ${uploadMiB.toFixed(1)} MiB; budget ${uploadBudgetMiB} MiB; compressed ${(Number(total[2]) / 1024).toFixed(1)} MiB (for information)`);
  if (!(uploadMiB <= uploadBudgetMiB)) {
    console.error("Worker upload is over budget. Keep client-only and development-only code out of the server bundle.");
    process.exitCode = 1;
  }
  const source = await readFile(bundle, "latin1");
  // Size of the server.mjs part of the upload (the multipart body Wrangler wrote), and how much of it is client-module entries stored once per page
  // (scripts/cf-share-manifests.mjs stores each once, so this should stay near zero).
  const boundary = /^--[^\r\n]+/.exec(source)?.[0];
  const partStart = source.indexOf("\r\n\r\n", source.indexOf('name="server.mjs"')) + 4;
  const partEnd = boundary ? source.indexOf(`\r\n${boundary}`, partStart) : -1;
  if (partStart < 4 || partEnd < 0) throw new Error("Could not find the server.mjs part in the Worker bundle");
  const serverMiB = (partEnd - partStart) / 1048576;
  const repeated = (source.slice(partStart, partEnd).match(/"\/[^"\n]+":\{id:\d+,name:"[^"]*",chunks:(?:\[\]|[A-Za-z_$][\w$]*),async:!?[01]\}/g) ?? []).reduce((sum, entry) => sum + entry.length, 0) / 1048576;
  console.log(`Worker server module (server.mjs): ${serverMiB.toFixed(1)} MiB; budget ${serverBudgetMiB} MiB; ${serverMiB >= serverReferenceMiB ? "+" : ""}${(serverMiB - serverReferenceMiB).toFixed(1)} MiB since 25 December; client-module map entries in it: ${repeated.toFixed(1)} MiB (stored per page, not shared)`);
  if (!(serverMiB <= serverBudgetMiB)) {
    console.error("The server module is over budget. A fresh Worker copy loads all of it on its first request; look at what was added (docs/performance/2026-12-19-u01.md).");
    process.exitCode = 1;
  }
  // The server handler must be its own module; if it is back in the main module, startup parses ~40 MB again.
  if (!/form-data; name="server\.mjs"/.test(source)) throw new Error("The Worker bundle has no separate server.mjs module (scripts/cf-split-server.mjs)");
  // Browser-only libraries (aliased away for server builds in next.config.ts) must not reach the Worker.
  for (const [name, signature] of [["pdfjs-dist", "Setting up fake worker"], ["maplibre-gl", "maplibregl-canvas-container"]]) {
    if (source.includes(signature)) { console.error(`${name} is in the Worker bundle; keep it browser-only (next.config.ts).`); process.exitCode = 1; }
  }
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
