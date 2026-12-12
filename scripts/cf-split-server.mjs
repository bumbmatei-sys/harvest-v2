// Run after `opennextjs-cloudflare build` and scripts/cf-patch-opennext.mjs (scripts/cf-build.sh does both).
// Cloudflare checks a new Worker version by evaluating its startup, with a 1 s CPU limit (error 10021). Most of that
// time was V8 parsing the one ~44 MB script, and ~40 MB of it is the OpenNext server handler, which only page requests
// use. This bundles that handler on its own, with the same Wrangler, compatibility settings and minification as the
// Worker, into cloudflare/worker/server.mjs. The Worker configs set `find_additional_modules`, so Wrangler uploads it as
// a separate module that is parsed when the first page request imports it, not at startup.
import { execFileSync } from "node:child_process";
import { copyFile, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const local = JSON.parse(await readFile("cloudflare/wrangler.local.json", "utf8"));
const config = ".open-next/server-split.wrangler.json";
// Absolute: Wrangler resolves a relative --outdir against the config file's directory.
const outdir = resolve(".open-next/server-split");
await writeFile(config, `${JSON.stringify({
  name: "harvest-server-split",
  main: "server-functions/default/handler.mjs",
  compatibility_date: local.compatibility_date,
  compatibility_flags: local.compatibility_flags,
  alias: { "server-only": "../cloudflare/server-only.mjs" },
  minify: true,
}, null, 2)}\n`);
await rm(outdir, { recursive: true, force: true });
execFileSync("cloudflare/tooling/node_modules/.bin/wrangler", ["deploy", "-c", config, "--dry-run", "--outdir", outdir], {
  stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
const bundled = await readFile(`${outdir}/handler.js`, "utf8");
// The handler must stay self-contained: only runtime built-ins may be imported, never another bundle-relative module.
const relative = [...bundled.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g)].map((match) => match[1]);
if (relative.length > 0) throw new Error(`The split server handler imports relative modules: ${relative.join(", ")}`);
if (!/export\s*\{[^}]*\bhandler\b[^}]*\}/.test(bundled)) throw new Error("The split server handler no longer exports `handler`");
await copyFile(`${outdir}/handler.js`, "cloudflare/worker/server.mjs");
console.log(`Split the OpenNext server handler into cloudflare/worker/server.mjs (${(bundled.length / 1e6).toFixed(1)} MB)`);
