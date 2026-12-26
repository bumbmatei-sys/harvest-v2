// 1, 20 and 50 people at once against a staging copy (or a local server): each opens one main screen after another. Reads only; the one write is
// signing in the made-up accounts through the test shortcut (docs/setup/qa-preview.md), which sends no mail. Accounts are the seeded
// @example.invalid ones (`npm run qa:preview-seed`). Refuses any address that is not a staging or local one. Output: .next/analyze/staging-load.md.
//
//   HARVEST_LOAD_URL=https://staging.<domain> QA_PREVIEW_TOKEN=... npx tsx --import ./scripts/server-only-node.mjs tests/perf/staging-load.ts
//
// HARVEST_LOAD_SECONDS (60) per step, HARVEST_LOAD_PEOPLE (1,20,50), HARVEST_LOAD_SESSIONS (6) accounts signed in and shared between the people,
// HARVEST_LOAD_ACCOUNTS (comma-separated) instead of the seeded ones.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { qaPeople } from "../../scripts/qa-preview-seed-data";

const token = process.env.QA_PREVIEW_TOKEN;
const url = new URL(process.env.HARVEST_LOAD_URL ?? "http://missing.invalid");
const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
if (!local && !(url.protocol === "https:" && url.hostname.startsWith("staging."))) throw new Error("HARVEST_LOAD_URL must be a staging.* https address or a local one");
if (!token) throw new Error("QA_PREVIEW_TOKEN is needed");
const base = url.origin;
const seconds = Number(process.env.HARVEST_LOAD_SECONDS ?? 60);
const steps = (process.env.HARVEST_LOAD_PEOPLE ?? "1,20,50").split(",").map(Number);
// Every fourth seeded person owns a ministry; owners first, then their admins.
const seeded = [0, 4, 8, 1, 5, 9, 2, 6, 10, 3, 7, 11].map((i) => qaPeople[i].email);
const accounts = (process.env.HARVEST_LOAD_ACCOUNTS?.split(",") ?? seeded).slice(0, Number(process.env.HARVEST_LOAD_SESSIONS ?? 6));
const screens = ["home", "crm/people", "giving/gifts", "giving/ledger", "campaigns", "calendar", "events", "communities", "crm/tasks", "docs"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const percentile = (values: number[], share: number) => { const s = [...values].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil(share * s.length) - 1)]) : 0; };

/** One signed-in account and the screens it can open. Staging allows three codes a minute from one address, so a refusal waits and tries again. */
async function signIn(email: string) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${base}/api/qa/sign-in`, { method: "POST", headers: { origin: base, "content-type": "application/json", "x-qa-preview-token": token! }, body: JSON.stringify({ email }) });
    if (response.status === 429 && attempt < 5) { console.log("sign-in limit, waiting 65 s"); await wait(65_000); continue; }
    if (response.status !== 204) throw new Error(`sign-in failed with ${response.status} (404: the shortcut is off or the token is wrong; 422: the account is not seeded)`);
    const cookie = response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const [ministry] = (await (await fetch(`${base}/api/workspaces`, { headers: { cookie } })).json()) as { tenantId: string }[];
    if (!ministry) throw new Error("a signed-in account has no ministry");
    return { cookie, paths: screens.map((screen) => `/workspaces/${ministry.tenantId}/${screen}`) };
  }
}

const sessions: Awaited<ReturnType<typeof signIn>>[] = [];
for (const email of accounts) sessions.push(await signIn(email));
console.log(`${sessions.length} accounts signed in`);

const lines = [`Target: ${local ? "local server" : "staging"}. ${sessions.length} accounts shared, ${seconds} s per step, full response time.`, "",
  "| People at once | Requests | Per second | Median ms | p95 ms | p99 ms | Errors |", "|---|---|---|---|---|---|---|"];
for (const people of steps) {
  const times: number[] = [], failures = new Map<string, number>();
  const started = Date.now(), end = started + seconds * 1000;
  await Promise.all(Array.from({ length: people }, async (_, person) => {
    const session = sessions[person % sessions.length];
    for (let step = person; Date.now() < end; step++) {
      const path = session.paths[step % session.paths.length], screen = path.split("/").slice(3).join("/"), at = performance.now();
      const failed = (why: string) => failures.set(`${why} ${screen}`, (failures.get(`${why} ${screen}`) ?? 0) + 1);
      try {
        const response = await fetch(`${base}${path}`, { headers: { cookie: session.cookie }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
        const body = await response.text();
        times.push(performance.now() - at);
        // A page that failed while streaming still says 200; the error screen's marker tells.
        if (response.status !== 200 || body.includes("NEXT_HTTP_ERROR_FALLBACK;500")) failed(String(response.status));
      } catch (error) { failed((error as Error).name); }
    }
  }));
  const errors = [...failures.values()].reduce((a, b) => a + b, 0), took = (Date.now() - started) / 1000;
  lines.push(`| ${people} | ${times.length} | ${(times.length / took).toFixed(1)} | ${percentile(times, 0.5)} | ${percentile(times, 0.95)} | ${percentile(times, 0.99)} | ${errors} |`);
  if (failures.size) lines.push("", `${people}: ${[...failures].map(([k, n]) => `${k} x${n}`).join(", ")}`, "");
  console.log(lines.at(-1));
}
const out = join(process.cwd(), ".next", "analyze");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "staging-load.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
process.exit(0);
