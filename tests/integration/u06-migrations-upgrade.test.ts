import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";
import { testDatabase } from "../database";

// Drizzle skips, without a word, a migration whose `when` is not later than the last one applied. So the four U06 migrations are checked by their
// recorded hashes, on a new database and on one that already stands at 0278, both migrated by the restricted owner.
const u06 = ["0284_church_details", "0285_minister_directory", "0287_inquiries", "0288_church_listing"];

it.each(["fresh", "upgraded from 0278"])("applies every U06 migration: %s", async (scenario) => {
  let before: number | null = null;
  const database = await testDatabase({ migrationOwner: true, ...(scenario === "fresh" ? {} : {
    beforeDeletionGuardMigration: async (admin) => { before = (await admin.query("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0].n; },
  }) });
  try {
    if (scenario !== "fresh") expect(before).toBe(journal.entries.filter((entry) => entry.idx <= 278).length);
    const applied = new Set((await database.admin.query("select hash from drizzle.__drizzle_migrations")).rows.map((row) => row.hash as string));
    for (const tag of u06) expect(applied.has(createHash("sha256").update(await readFile(`drizzle/${tag}.sql`, "utf8")).digest("hex")), tag).toBe(true);
    expect(applied.size).toBe(journal.entries.length);
  } finally { await database.close(); }
}, 300_000);
