import { readFileSync } from "node:fs";
import { agedBranches, type Branch } from "./restore-drill";

// U01-11. `npm run restore-drill:branch-ages -- branches.json`, where the file is the provider's branch list ({ "branches": [...] }).
// It makes no network call and deletes nothing. Exits 1 when a branch is past its 30 days.
const path = process.argv[2];
if (!path) { console.error("branch_list_file_required"); process.exit(2); }
const { branches } = JSON.parse(readFileSync(path, "utf8")) as { branches: Branch[] };
const report = agedBranches(branches, new Date());
for (const branch of report) {
  console.log(`${branch.daysLeft <= 0 ? "PAST DUE" : `${branch.daysLeft} days left`}  ${branch.name}  (${branch.days ?? "unknown"} days old)`);
}
process.exitCode = report.some((branch) => branch.daysLeft <= 0) ? 1 : 0;
