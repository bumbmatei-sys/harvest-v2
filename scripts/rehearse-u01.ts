// `npm run rehearse:u01`: the U01 release rehearsal (docs/acceptance/u01.md). Starts a throwaway PostgreSQL 16 cluster on loopback, runs
// tests/rehearsal against it with synthetic data only, and removes the cluster. Nothing outside this machine is contacted.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const bin = process.env.PG16_BIN ?? "/usr/lib/postgresql/16/bin";
if (!existsSync(join(bin, "pg_ctl"))) { console.error("U01_NEEDS_POSTGRESQL_16 (set PG16_BIN)"); process.exit(1); }
if ([process.env.NODE_ENV, process.env.HARVEST_ENV, process.env.VERCEL_ENV].includes("production")) { console.error("U01_PRODUCTION_REFUSED"); process.exit(1); }

const port = await new Promise<number>((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => { const address = server.address(); server.close(() => resolve((address as { port: number }).port)); });
});
const root = mkdtempSync(join(tmpdir(), "harvest-u01-"));
const data = join(root, "data"), passwordFile = join(root, "password");
const password = randomBytes(24).toString("hex");
writeFileSync(passwordFile, password, { mode: 0o600 });
// PostgreSQL refuses to run as root: hand the cluster directory to the postgres system user.
const asPostgres = process.getuid?.() === 0;
const run = (command: string, args: string[]) => asPostgres
  ? execFileSync("runuser", ["-u", "postgres", "--", command, ...args], { stdio: ["ignore", "ignore", "inherit"] })
  : execFileSync(command, args, { stdio: ["ignore", "ignore", "inherit"] });
if (asPostgres) { chmodSync(root, 0o755); execFileSync("chown", ["-R", "postgres", root]); }

let status = 1;
let started = false;
try {
  run(join(bin, "initdb"), ["-D", data, "-U", "postgres", "--pwfile", passwordFile, "--auth-host=scram-sha-256", "--auth-local=trust", "--encoding=UTF8", "--locale=C.UTF-8"]);
  run(join(bin, "pg_ctl"), ["-D", data, "-w", "-l", join(root, "server.log"), "-o", `-p ${port} -h 127.0.0.1 -k ${root}`, "start"]);
  started = true;
  run(join(bin, "createdb"), ["-h", root, "-p", String(port), "-U", "postgres", "harvest_test"]);
  const env = { ...process.env, TEST_DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/harvest_test`, PG16_BIN: bin };
  status = spawnSync("npx", ["--no-install", "vitest", "run", "--project", "rehearsal", ...process.argv.slice(2)], { stdio: "inherit", env }).status ?? 1;
} finally {
  if (started) run(join(bin, "pg_ctl"), ["-D", data, "-m", "immediate", "stop"]);
  rmSync(root, { recursive: true, force: true });
}
process.exitCode = status;
