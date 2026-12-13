// Phase 8 speed measurement, local only (loaded by tests/perf/measure-navigation.ts through NODE_OPTIONS=--import).
// Wraps pg's Client.prototype.query to record when each database query started and finished, and serves the record on a loopback port
// (HARVEST_PERF_PROBE_PORT) so the measuring script can read how many queries, and how many one-after-another rounds, one page request made.
// It never records query values, only the first words of the SQL text. It refuses to load without the probe port, so it cannot ride along elsewhere.
import { createRequire } from "node:module";
import http from "node:http";

const port = Number(process.env.HARVEST_PERF_PROBE_PORT);
if (!port) throw new Error("PERF_PROBE_PORT_REQUIRED");
// The app's own copy of pg, through the CommonJS cache the Next server's require() shares, so the wrapper sees its queries.
const pg = createRequire(`${process.cwd()}/package.json`)("pg");
let log = [];
const original = pg.Client.prototype.query;
pg.Client.prototype.query = function query(...args) {
  const start = performance.now();
  const text = typeof args[0] === "string" ? args[0] : args[0] && typeof args[0].text === "string" ? args[0].text : "";
  const result = original.apply(this, args);
  const record = () => log.push({ start, end: performance.now(), sql: text.replace(/\s+/g, " ").trim().slice(0, 60) });
  if (result && typeof result.then === "function") result.then(record, record);
  return result;
};
http.createServer((request, response) => {
  if (request.url === "/reset") { log = []; response.end("{}"); return; }
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(log));
}).listen(port, "127.0.0.1").unref();
