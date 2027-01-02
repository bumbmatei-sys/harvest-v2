// Turns the audit's .jsonl files into one table, slowest first. Green: target met. Red: missed. `node tests/perf/audit-table.mjs file.jsonl...`
import { readFileSync } from "node:fs";

const targets = { reaction: 100, content: 500, cold: 2500, back: 100 };
const mark = (value, limit) => value === null || value === undefined ? "-" : `${value <= limit ? "🟢" : value <= limit * 2 ? "🟡" : "🔴"} ${value}`;
for (const file of process.argv.slice(2)) {
  const rows = new Map();
  for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const row = JSON.parse(line);
    rows.set(row.pattern, { ...rows.get(row.pattern), [row.pass]: row });
  }
  const short = (pattern) => pattern.replace("/workspaces/[tenantId]", "M").replace("(member)/", "");
  const list = [...rows].map(([pattern, { server = {}, phone = {} }]) => ({ pattern, server, phone }));
  const measured = list.filter((r) => r.phone.cold !== undefined && !r.phone.redirect).sort((a, b) => (b.phone.content ?? b.phone.cold) - (a.phone.content ?? a.phone.cold));
  console.log(`\n## ${file.split("/").pop()} (M = the ministry app)\n\nOn the phone, ms. Targets: tap shows something < ${targets.reaction}, tap to content < ${targets.content}, back < ${targets.back}, first load < ${targets.cold}.\n`);
  console.log("| Page | Tap: first sign | Tap to content | Again | Back | First load | Queries / in a row | KB per tap | Longest freeze |\n|---|---|---|---|---|---|---|---|---|");
  for (const { pattern, phone: p, server: s } of measured)
    console.log(`| ${short(pattern)} | ${mark(p.reaction, targets.reaction)} | ${mark(p.content, targets.content)} | ${mark(p.again, targets.content)} | ${mark(p.back, targets.back)} | ${mark(p.cold, targets.cold)} | ${p.queries ?? s.queries} / ${p.rounds ?? s.rounds} | ${p.kB ?? p.coldKB} | ${p.longest ?? "-"} |`);
  const serverOnly = list.filter((r) => r.phone.cold === undefined && r.server.ms !== undefined && !r.server.redirect && !r.server.skipped).sort((a, b) => b.server.ms - a.server.ms);
  if (serverOnly.length) {
    console.log("\nServer only so far (phone pass still to come), slowest first:\n\n| Page | Server ms | First byte ms | Queries / in a row | KB of page |\n|---|---|---|---|---|");
    for (const { pattern, server: s } of serverOnly) console.log(`| ${short(pattern)} | ${s.ms} | ${s.ttfb} | ${s.queries} / ${s.rounds} | ${s.kB} |`);
  }
  const moved = list.filter((r) => r.server.redirect || r.phone.redirect), closed = list.filter((r) => !r.server.redirect && (r.server.skipped || r.phone.skipped));
  console.log(`\nSends on to another page (${moved.length}): ${moved.map((r) => short(r.pattern)).join(", ") || "none"}`);
  console.log(`\nCould not be opened (${closed.length}): ${closed.map((r) => `${short(r.pattern)} (${r.server.skipped ?? r.phone.skipped})`).join("; ") || "none"}`);
}
