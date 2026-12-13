#!/usr/bin/env node
// Phase 8 speed measurement: what JavaScript each page makes the browser download before it can run (its "first load"), and what is inside.
//
//   npm run perf:bundles            builds with webpack (the bundler staging ships) and the analyzer on, then writes the report
//   npm run perf:bundles -- --no-build   reuses the last analyzed build in .next
//
// Output: .next/analyze/route-sizes.json and .next/analyze/report.md (plus client.json, webpack-bundle-analyzer's report of the browser bundle).
// Sizes are measured from the built files: raw (minified) bytes, and gzip and brotli as the browser downloads them. Module and package
// shares come from webpack-bundle-analyzer's parsed (minified) sizes. Nothing here changes the app; the analyzer is on only for this build.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import vm from "node:vm";

const root = process.cwd();
const dist = join(root, ".next");
const out = join(dist, "analyze");
const args = new Set(process.argv.slice(2));

if (!args.has("--no-build")) {
  const env = { ...process.env, HARVEST_ANALYZE: "json", NEXT_TELEMETRY_DISABLED: "1" };
  const build = spawnSync("npm", ["run", "build"], { stdio: "inherit", env });
  if (build.status !== 0) { console.error("perf:bundles: the build failed"); process.exit(build.status ?? 1); }
}
if (!existsSync(join(dist, "build-manifest.json"))) { console.error("perf:bundles: no build in .next (run without --no-build)"); process.exit(1); }

const sizeCache = new Map();
/** Raw, gzip and brotli bytes of one built file under .next. */
function fileSize(file) {
  if (sizeCache.has(file)) return sizeCache.get(file);
  const path = join(dist, file);
  let size = { raw: 0, gzip: 0, brotli: 0, missing: true };
  if (existsSync(path)) {
    const buffer = readFileSync(path);
    size = { raw: buffer.length, gzip: gzipSync(buffer, { level: 9 }).length,
      brotli: brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length, missing: false };
  }
  sizeCache.set(file, size);
  return size;
}
const sum = (files) => files.reduce((total, file) => { const size = fileSize(file); return { raw: total.raw + size.raw, gzip: total.gzip + size.gzip, brotli: total.brotli + size.brotli }; }, { raw: 0, gzip: 0, brotli: 0 });
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;

function walk(dir, match, found = []) {
  if (!existsSync(dir)) return found;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, match, found);
    else if (match(name)) found.push(path);
  }
  return found;
}

const buildManifest = JSON.parse(readFileSync(join(dist, "build-manifest.json"), "utf8"));
const rootMain = [...(buildManifest.polyfillFiles ?? []).filter((file) => !file.includes("polyfill")), ...(buildManifest.rootMainFiles ?? [])];
const polyfills = (buildManifest.polyfillFiles ?? []).filter((file) => file.includes("polyfill"));

/**
 * Every App Router page with the browser chunks its client components can need: the union of the chunks of every client module in the page's
 * client reference manifest (its layouts and page). Chunks that only `import()` (lazy) loads are not in it. This is an upper bound of what a
 * first visit downloads: a client component the page never renders is still counted.
 */
function pages() {
  const manifests = walk(join(dist, "server", "app"), (name) => name === "page_client-reference-manifest.js");
  const result = [];
  for (const file of manifests) {
    const sandbox = { globalThis: {} };
    vm.runInNewContext(readFileSync(file, "utf8"), sandbox);
    for (const [entry, manifest] of Object.entries(sandbox.globalThis.__RSC_MANIFEST ?? {})) {
      if (!entry.endsWith("/page")) continue;
      const files = new Set();
      for (const item of Object.values(manifest.clientModules ?? {})) {
        const chunks = item.chunks ?? [];
        for (let index = 1; index < chunks.length; index += 2) files.add(decodeURIComponent(chunks[index].replace(/^\/_next\//, "")));
      }
      const css = new Set(Object.values(manifest.entryCSSFiles ?? {}).flat().map((item) => (typeof item === "string" ? item : item.path).replace(/^\/_next\//, "")));
      result.push({ route: entry.slice(0, -"/page".length) || "/", files: [...files], css: [...css] });
    }
  }
  return result.sort((a, b) => a.route.localeCompare(b.route));
}

const pageList = pages();
// The shell every ministry page shares (root and /workspaces/[tenantId] layouts): the JS a section change does not download again.
const workspaceEntries = pageList.filter((item) => item.route.startsWith("/workspaces/[tenantId]"));
const sharedShell = workspaceEntries.length ? workspaceEntries.map((item) => new Set([...rootMain, ...item.files])).reduce((a, b) => new Set([...a].filter((file) => b.has(file)))) : new Set(rootMain);
const routes = pageList.map((entry) => {
  const files = [...new Set([...rootMain, ...entry.files])];
  const baseline = entry.route.startsWith("/workspaces/[tenantId]") ? sharedShell : new Set(rootMain);
  const pageOnly = files.filter((file) => !baseline.has(file));
  return { route: entry.route, files, pageFiles: pageOnly, firstLoad: sum(files), pageOnly: sum(pageOnly), css: sum(entry.css) };
});
const workspaceRoutes = routes.filter((item) => item.route.startsWith("/workspaces/[tenantId]"));

// What is inside: webpack-bundle-analyzer's parsed (minified) size per module, grouped into npm packages or app folders.
const analyzer = existsSync(join(out, "client.json")) ? JSON.parse(readFileSync(join(out, "client.json"), "utf8")) : null;
const chunkModules = new Map();
if (analyzer) {
  for (const chunk of analyzer) {
    const modules = [];
    const visit = (node) => {
      if (node.groups?.length) { for (const child of node.groups) visit(child); return; }
      if (node.path || node.label) modules.push({ path: (node.path ?? node.label).replace(/^\.\//, ""), parsed: node.parsedSize ?? 0, gzip: node.gzipSize ?? 0 });
    };
    for (const group of chunk.groups ?? []) visit(group);
    chunkModules.set(chunk.label.replace(/^\/?_next\//, ""), modules);
  }
}
/** The npm package, or the app folder two levels under src/, a module belongs to. */
function owner(path) {
  const clean = path.replace(/ \+ \d+ modules.*$/, "").replace(/^.*?node_modules[\\/]/, "node_modules/");
  const pkg = clean.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (pkg) return pkg[1];
  const app = clean.match(/(?:^|\/)src\/((?:[^/]+\/){0,2}[^/]+)/);
  if (app) return `src/${app[1].replace(/\.[jt]sx?$/, "")}`;
  return clean.split("/").slice(0, 3).join("/");
}
function contents(files) {
  const totals = new Map();
  for (const file of files) for (const entry of chunkModules.get(file) ?? []) {
    const key = owner(entry.path), item = totals.get(key) ?? { parsed: 0, gzip: 0 };
    item.parsed += entry.parsed; item.gzip += entry.gzip; totals.set(key, item);
  }
  return [...totals.entries()].map(([name, size]) => ({ name, ...size })).sort((a, b) => b.parsed - a.parsed);
}

const shell = sum([...sharedShell]);

// Lazy chunks (dynamic import): not in any page's first load, fetched on demand.
const allChunks = walk(join(dist, "static", "chunks"), (name) => name.endsWith(".js")).map((path) => relative(dist, path).split(sep).join("/"));
const firstLoadChunks = new Set(routes.flatMap((item) => item.files));
const lazy = allChunks.filter((file) => !firstLoadChunks.has(file) && !polyfills.includes(file)).map((file) => ({ file, ...fileSize(file) })).sort((a, b) => b.gzip - a.gzip);

const focus = (process.env.HARVEST_PERF_ROUTES ?? [
  "/workspaces/[tenantId]/home", "/workspaces/[tenantId]/crm/people", "/workspaces/[tenantId]/crm/pipelines", "/workspaces/[tenantId]/campaigns",
  "/workspaces/[tenantId]/campaigns/new", "/workspaces/[tenantId]/campaigns/drafts/[draftId]", "/workspaces/[tenantId]/campaigns/[campaignId]",
  "/workspaces/[tenantId]/giving", "/workspaces/[tenantId]/communities", "/workspaces/[tenantId]/courses", "/workspaces/[tenantId]/social/planner",
  "/workspaces/[tenantId]/social/inbox", "/workspaces/[tenantId]/newsletter", "/workspaces/[tenantId]/calendar", "/workspaces/[tenantId]/events",
  "/workspaces/[tenantId]/settings", "/workspaces/[tenantId]/docs", "/workspaces/[tenantId]/link-in-bio",
].join(",")).split(",");

const json = {
  measuredAt: new Date().toISOString(),
  commit: spawnSync("git", ["rev-parse", "--short=12", "HEAD"], { encoding: "utf8" }).stdout.trim() || null,
  rootMain: { files: rootMain, ...sum(rootMain) }, polyfills: { files: polyfills, ...sum(polyfills), note: "legacy browsers only (nomodule)" },
  workspaceShell: { files: [...sharedShell], ...shell },
  routes: routes.map(({ route, firstLoad, pageOnly, css, pageFiles }) => ({ route, firstLoad, pageOnly, css, pageFiles })),
  lazyChunks: lazy.slice(0, 40),
  contents: Object.fromEntries(focus.filter((route) => routes.some((item) => item.route === route)).map((route) => {
    const item = routes.find((entry) => entry.route === route);
    return [route, { all: contents(item.files).slice(0, 15), pageOnly: contents(item.pageFiles).slice(0, 15) }];
  })),
  shellContents: contents([...sharedShell]).slice(0, 25),
};
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "route-sizes.json"), JSON.stringify(json, null, 2));

const row = (item) => `| \`${item.route}\` | ${kb(item.firstLoad.brotli)} | ${kb(item.firstLoad.gzip)} | ${kb(item.firstLoad.raw)} | ${kb(item.pageOnly.brotli)} | ${kb(item.pageOnly.raw)} |`;
const lines = [
  `# Client JavaScript per route (${json.measuredAt.slice(0, 10)}, commit ${json.commit ?? "unknown"})`, "",
  "First load = every JS file the page's client components can need (upper bound; lazy chunks excluded). Page only = what the page adds on top of",
  "the chunks every ministry page shares (for /workspaces pages) or the root chunks (others): on an in-app section change, roughly what is",
  "downloaded and parsed new if not already cached. Brotli is what Cloudflare sends.", "",
  `Root (framework + app bootstrap, every page): ${kb(json.rootMain.brotli)} brotli, ${kb(json.rootMain.raw)} raw.`,
  `Ministry shell (shared by all ${workspaceRoutes.length} /workspaces/[tenantId] pages, root included): ${kb(shell.brotli)} brotli, ${kb(shell.raw)} raw.`, "",
  "## Heaviest first loads", "", "| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |", "|---|---|---|---|---|---|",
  ...[...routes].sort((a, b) => b.firstLoad.brotli - a.firstLoad.brotli).slice(0, 30).map(row), "",
  "## Main screens", "", "| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |", "|---|---|---|---|---|---|",
  ...focus.map((route) => routes.find((item) => item.route === route)).filter(Boolean).map(row), "",
  "## What the ministry shell carries (parsed, minified)", "", "| Package or folder | Parsed | gzip |", "|---|---|---|",
  ...json.shellContents.map((item) => `| ${item.name} | ${kb(item.parsed)} | ${kb(item.gzip)} |`), "",
  ...Object.entries(json.contents).flatMap(([route, { pageOnly }]) => [`### ${route}: page-only contents`, "", "| Package or folder | Parsed | gzip |", "|---|---|---|",
    ...pageOnly.map((item) => `| ${item.name} | ${kb(item.parsed)} | ${kb(item.gzip)} |`), ""]),
  "## Largest lazy chunks (loaded on demand, not in any first load)", "", "| Chunk | br | raw |", "|---|---|---|",
  ...lazy.slice(0, 15).map((item) => `| ${item.file} | ${kb(item.brotli)} | ${kb(item.raw)} |`), "",
];
writeFileSync(join(out, "report.md"), lines.join("\n"));
console.log(`perf:bundles: ${routes.length} routes. Report: ${relative(root, join(out, "report.md"))}`);
