/**
 * Every migration new on this branch has to sit above the base branch's last one, in number and in time, rising in journal order: a database that
 * was updated to the base silently skips a migration whose time is below the last one it applied.
 *
 * Usage: npx tsx scripts/check-journal-order.ts <base git ref>
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

type Entry = { idx: number; tag: string; when: number };
const file = "drizzle/meta/_journal.json";
const ref = process.argv[2];
if (!ref) throw new Error("Pass the base git ref, for example origin/main.");
const base = (JSON.parse(execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8", maxBuffer: 64 << 20 })) as { entries: Entry[] }).entries;
const head = (JSON.parse(readFileSync(file, "utf8")) as { entries: Entry[] }).entries;

const faults: string[] = [];
base.forEach((entry, index) => {
  const same = head[index];
  if (!same || same.idx !== entry.idx || same.tag !== entry.tag || same.when !== entry.when) faults.push(`${entry.tag} of ${ref} is missing, moved or changed`);
});
let last = base.at(-1) ?? { idx: -1, tag: "", when: 0 };
for (const entry of head.slice(base.length)) {
  if (entry.idx <= last.idx) faults.push(`${entry.tag}: number ${entry.idx} is not above ${last.tag}`);
  if (entry.when <= last.when) faults.push(`${entry.tag}: time ${entry.when} is not above ${last.tag}, so an updated database would skip it`);
  if (entry.when > Date.now()) faults.push(`${entry.tag}: time ${entry.when} is in the future`);
  last = entry;
}
if (faults.length) { console.error(faults.join("\n")); process.exit(1); }
console.log(`${head.length - base.length} new migrations rise above ${ref}.`);
