import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

// A mistyped database address must not reach the output: it carries the password.
const scripts = [["scripts/check-applied-migrations.ts", "DATABASE_URL_UNPOOLED"], ["scripts/restore-drill-compare.ts", "DRILL_SOURCE_URL"]] as const;

it.each(scripts)("%s prints no part of an address it cannot read, or one it refuses", (script, variable) => {
  for (const address of ["postgresql://owner:not-a-real-secret@[bad/db", "postgresql://owner:not-a-real-secret@db.example.invalid/db"]) {
    const run = spawnSync("npx", ["tsx", script], { env: { ...process.env, [variable]: address }, encoding: "utf8" });
    expect(run.status, address).toBe(2);
    expect(`${run.stdout}${run.stderr}`).not.toContain("not-a-real-secret");
  }
}, 60_000);
