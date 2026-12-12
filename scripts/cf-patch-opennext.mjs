// CF-07: run after `opennextjs-cloudflare build`. OpenNext 1.20.18 (@opennextjs/aws 4.2.0) bundles its edge converter's
// `import cookie from "cookie"` without Node's CommonJS interop, and cookie 1.x marks itself __esModule with no default,
// so `cookie.default.parse` is undefined and every request with a Cookie header throws before reaching the app.
// Replace exactly that call with one that falls back to the module itself; fail if the build no longer matches.
import { readFile, writeFile } from "node:fs/promises";

const files = [".open-next/middleware/handler.mjs", ".open-next/server-functions/default/handler.mjs", ".open-next/server-functions/default/index.mjs"];
const broken = "import_cookie.default.parse(";
const fixed = "(import_cookie.default ?? import_cookie).parse(";
let patched = 0;
for (const file of files) {
  const source = await readFile(file, "utf8").catch(() => undefined);
  if (source === undefined) continue;
  const count = source.split(broken).length - 1;
  if (count > 1) throw new Error(`Unexpected OpenNext output in ${file}: ${count} cookie parse calls`);
  if (count === 1) { await writeFile(file, source.replace(broken, fixed)); patched++; }
}
if (patched === 0) throw new Error("OpenNext output changed: no cookie parse call to patch; re-check CF-07 before removing this step");
console.log(`Patched the OpenNext cookie import in ${patched} file(s)`);

// The server handler is uploaded as its own module (scripts/cf-split-server.mjs) so the Worker does not parse it at
// startup. Load it through cloudflare/server-slot.mjs, which the entry points at that module; fail if the output changed.
const worker = ".open-next/worker.js";
const serverImport = 'await import("./server-functions/default/handler.mjs")';
const workerSource = await readFile(worker, "utf8");
const imports = workerSource.split(serverImport).length - 1;
if (imports !== 1) throw new Error(`Unexpected OpenNext output in ${worker}: ${imports} server handler imports`);
await writeFile(worker, `import { loadServerHandler } from "../cloudflare/server-slot.mjs";\n${workerSource.replace(serverImport, "await loadServerHandler()")}`);
console.log("Patched the OpenNext server handler import");

// Next 16 compiles src/proxy.ts as a webpack async module (its import graph reaches src/i18n/messages.ts, which webpack
// marks async), so `require` returns a Promise of the exports. OpenNext 1.20.18 wraps that Promise in esbuild's
// `__toESM`, which copies it into a plain object that inherits Promise.prototype.then; awaiting it threw "Method
// Promise.prototype.then called on incompatible receiver" and every page answered 500. Await the module itself, which
// works for both an async module and plain exports (both carry `default`). Fail if the output no longer matches.
const middleware = ".open-next/middleware/handler.mjs";
const wrappedRequire = "__toESM(require_middleware())";
const middlewareSource = await readFile(middleware, "utf8");
const wrapped = middlewareSource.split(wrappedRequire).length - 1;
if (wrapped !== 1) throw new Error(`Unexpected OpenNext output in ${middleware}: ${wrapped} wrapped middleware requires`);
await writeFile(middleware, middlewareSource.replace(wrappedRequire, "require_middleware()"));
console.log("Patched the OpenNext middleware module load");
