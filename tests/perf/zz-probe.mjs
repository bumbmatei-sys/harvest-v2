import { createRequire } from "node:module";
import http from "node:http";
import { AsyncLocalStorage } from "node:async_hooks";
const port = Number(process.env.HARVEST_PERF_PROBE_PORT), delay = Number(process.env.ZZ_DELAY ?? 0);
const pg = createRequire(`${process.cwd()}/package.json`)("pg");
const als = new AsyncLocalStorage(); let reqs = [], orphan = [];
const original = pg.Client.prototype.query;
pg.Client.prototype.query = function query(...args) {
  const store = als.getStore(), text = typeof args[0] === "string" ? args[0] : args[0]?.text ?? "";
  const start = performance.now();
  const stack = process.env.ZZ_STACK ? new Error().stack.split("\n").slice(2, 14).join("|") : undefined;
  const go = () => original.apply(this, args);
  // Simulated distance: every statement of a request waits its turn on one connection and costs one trip.
  let result; if (delay && store && typeof args.at(-1) !== "function") { const turn = (store.chain ?? Promise.resolve()).then(() => new Promise((r) => setTimeout(r, delay))).then(go); store.chain = turn.then(() => {}, () => {}); result = turn; } else result = go();
  const done = (r) => (store ? store.q : orphan).push({ start, ms: performance.now() - start, rows: r?.rowCount ?? 0, sql: text.replace(/\s+/g, " ").trim().slice(0, 400), stack });
  if (result && typeof result.then === "function") result.then(done, done);
  return result;
};
const nativeFetch = globalThis.fetch; globalThis.fetch = async function (...a) { const r = als.getStore(), u = String(a[0]?.url ?? a[0]), t = performance.now(); try { return await nativeFetch.apply(this, a); } finally { if (r) (r.out ??= []).push({ u: u.slice(0, 80), ms: performance.now() - t }); } };
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (type, req, res) {
  if (type !== "request" || this.zzProbe) return emit.apply(this, arguments);
  const r = { url: req.url, method: req.method, rsc: req.headers.rsc === "1", at: Date.now(), start: performance.now(), q: [], first: 0, end: 0, bytes: 0, status: 0 };
  const write = res.write, end = res.end;
  res.write = function (c, ...a) { if (!r.first) r.first = performance.now(); return write.call(this, c, ...a); };
  res.end = function (...a) { if (!r.first) r.first = performance.now(); return end.apply(this, a); };
  res.on("close", () => { r.end = performance.now(); r.status = res.statusCode; }); reqs.push(r);
  return als.run(r, () => emit.apply(this, arguments));
};
const server = http.createServer((q, s) => { if (q.url === "/reset") { reqs = []; orphan = []; return s.end("{}"); } s.setHeader("content-type", "application/json"); s.end(JSON.stringify({ reqs, orphan })); });
server.zzProbe = true; server.listen(port, "127.0.0.1").unref();
