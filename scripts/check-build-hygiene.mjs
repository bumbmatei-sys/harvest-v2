#!/usr/bin/env node
// Checks the real production build in .next (run after `npm run build`): what a visitor's browser can download.
//
//   node scripts/check-build-hygiene.mjs
//
// 1. No source maps: no .map file and no sourceMappingURL comment among the files served as they are.
// 2. No debug output: no `debugger`, and no console.log/debug/info/trace/table/dir except the libraries' own, listed below. console.warn and
//    console.error stay: they are how a broken page is diagnosed.
// 3. Harvest staff screens and development-only screens are not in the JavaScript any ordinary page downloads.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

/** Debug output that ships inside libraries, each behind the library's own debug switch: a fragment of the call, and why it is there. */
export const LIBRARY_DEBUG_CALLS = [
  // pdfjs: verbosity-gated messages.
  "console.info(`Info: ${",
  // maplibre (supercluster and geojson-vt): printed only with their `log`/`debug` options, which Harvest does not set.
  'console.log("z%d: %d clusters', 'console.log("drilling down to z%d', 'console.log("features: %d', 'console.log("found parent tile',
  'console.log("index: maxZoom', 'console.log("invalidate tile', 'console.log("invalidating tiles', 'console.log("tile z%d', 'console.log("tiles generated',
  // lib0's own logger (under Yjs), called only by its debugging helpers. The short names are the minifier's and change from build to build,
  // so the whole statement is matched: log the arguments, then hand the same arguments to lib0's on-page consoles.
  /^console\.log\(\.\.\.[\w$]{1,3}\(([\w$]{1,3})\)\),[\w$]{1,3}\.forEach\(([\w$]{1,3})=>\2\.print\(\1\)\)/,
];
/** Source folders whose code only Harvest staff (/platform) or a developer may download. */
// The staff folder, and the staff screens that live beside their subject as `staff-*.tsx`.
export const STAFF_SOURCES = /[\\/]src[\\/]components[\\/](platform[\\/]|(.*[\\/])?staff-[a-z0-9-]+\.tsx$)/;
export const DEVELOPMENT_SOURCES = /[\\/]src[\\/]components[\\/]dev[\\/]/;

const files = (dir) => !existsSync(dir) ? [] : readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});

export function sourceMapProblems(name, text) {
  if (name.endsWith(".map")) return [`${name}: a source map is served`];
  return /\.(js|css|mjs)$/.test(name) && /[#@]\s*sourceMappingURL=/.test(text) ? [`${name}: points to a source map`] : [];
}

export function debugProblems(name, text, allowed = LIBRARY_DEBUG_CALLS) {
  const problems = [];
  for (const match of text.matchAll(/\bconsole(?:\.(?:log|debug|info|trace|table|dir)|\[\s*["'`](?:log|debug|info|trace|table|dir)["'`]\s*\])\(/g)) {
    const call = text.slice(match.index, match.index + 80);
    if (!allowed.some((start) => typeof start === "string" ? call.startsWith(start) : start.test(call))) problems.push(`${name}: debug output: ${call.slice(0, 60)}`);
  }
  if (/(^|[;{}\s])debugger\s*(;|})/.test(text)) problems.push(`${name}: a debugger statement`);
  return problems;
}

/** `pages`: [{ route, modules: [{ source, id, chunks }] }]; `read(chunk)`: the chunk's text. */
export function deliveryProblems(pages, read) {
  const problems = [], restricted = new Map();
  for (const page of pages) for (const entry of page.modules) {
    if (DEVELOPMENT_SOURCES.test(entry.source)) problems.push(`${page.route}: development-only code is in the build: ${entry.source}`);
    if (STAFF_SOURCES.test(entry.source)) restricted.set(String(entry.id), entry.source);
  }
  // Which built files define one of the staff modules.
  const chunks = [...new Set(pages.flatMap((page) => page.modules.flatMap((item) => item.chunks)))];
  const staffChunks = new Map(), seen = new Set();
  for (const chunk of chunks) {
    const text = read(chunk);
    for (const [id, source] of restricted) if (new RegExp(`[{,]${id}:(?:function\\b|\\(|[\\w$]+=>)`).test(text)) { staffChunks.set(chunk, source); seen.add(source); }
  }
  // Each staff screen the pages list must be found in a built file, and there is at least one: otherwise the check reads nothing.
  if (!restricted.size) problems.push("no page lists a staff screen: the check no longer reads this build");
  for (const source of new Set(restricted.values())) if (!seen.has(source)) problems.push(`no built file holds ${source}: the check no longer reads this build`);
  for (const page of pages.filter((item) => !/^\/platform(\/|$)/.test(item.route))) {
    for (const chunk of new Set(page.modules.flatMap((item) => item.chunks))) {
      if (staffChunks.has(chunk)) problems.push(`${page.route}: downloads staff-only code (${staffChunks.get(chunk)}) in ${chunk}`);
    }
  }
  return [...new Set(problems)];
}

/** Every page of the build with the client modules of its client reference manifest and the built files each one needs. */
function readPages(dist) {
  return files(join(dist, "server", "app")).filter((path) => path.endsWith("page_client-reference-manifest.js")).flatMap((path) => {
    const sandbox = { globalThis: {} };
    vm.runInNewContext(readFileSync(path, "utf8"), sandbox);
    return Object.entries(sandbox.globalThis.__RSC_MANIFEST ?? {}).filter(([entry]) => entry.endsWith("/page")).map(([entry, manifest]) => ({
      route: entry.slice(0, -"/page".length) || "/",
      modules: Object.entries(manifest.clientModules ?? {}).map(([source, item]) => ({ source, id: item.id,
        // The manifest lists each chunk as an id followed by its file.
        chunks: (item.chunks ?? []).filter((_, index) => index % 2 === 1).map((file) => decodeURIComponent(file.replace(/^\/_next\//, ""))) })),
    }));
  });
}

export function checkBuild(root) {
  const dist = join(root, ".next"), served = [...files(join(dist, "static")), ...files(join(root, "public"))];
  if (!existsSync(join(dist, "BUILD_ID"))) return ["no production build in .next: run `npm run build` first"];
  const problems = [];
  for (const path of served) {
    const name = relative(root, path).split(sep).join("/"), text = /\.(js|mjs|css|map)$/.test(name) ? readFileSync(path, "utf8") : "";
    problems.push(...sourceMapProblems(name, text));
    // public/map-dev and other hand-written files are served too.
    if (/\.(js|mjs)$/.test(name)) problems.push(...debugProblems(name, text));
  }
  const pages = readPages(dist);
  if (!pages.length) problems.push("the build lists no pages: the check no longer reads this build");
  problems.push(...deliveryProblems(pages, (chunk) => existsSync(join(dist, chunk)) ? readFileSync(join(dist, chunk), "utf8") : ""));
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = checkBuild(process.cwd());
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exit(1);
  console.log("Build hygiene: no source maps, no debug output, staff and development screens stay out of ordinary pages.");
}
