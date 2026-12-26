import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";
import { testDatabase } from "../database";

// Drizzle skips, without a word, a migration whose `when` is not later than the last one applied. So the four U06 migrations are checked by their
// recorded hashes: on a new database, on one at 0278 and on one where ui-rework stands (0283), all migrated by the restricted owner.
// U05's 0286 comes last, after 0288, so it is checked the same way, also on a database that already has U06.
const u06 = ["0284_church_details", "0285_minister_directory", "0287_inquiries", "0288_church_listing", "0286_public_addresses", "0308_church_listing_facts_retention", "0309_u06_filters_terms_expiry", "0310_u06_church_facts"];
const starts = [["upgraded from 0278", "beforeDeletionGuardMigration", 278], ["upgraded from ui-rework (0283)", "beforeChurchDetailsMigration", 283], ["upgraded from U06 (0288)", "beforePublicAddressesMigration", 288]] as const;

it.each(["fresh", ...starts.map(([name]) => name)])("applies every U06 migration: %s", async (scenario) => {
  const start = starts.find(([name]) => name === scenario);
  let before: number | null = null;
  const database = await testDatabase({ migrationOwner: true, ...(start && {
    [start[1]]: async (admin: { query: (text: string) => Promise<{ rows: { n: number }[] }> }) => { before = (await admin.query("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0].n; },
  }) });
  try {
    if (start) expect(before).toBe(journal.entries.filter((entry) => entry.idx <= start[2]).length);
    const applied = new Set((await database.admin.query("select hash from drizzle.__drizzle_migrations")).rows.map((row) => row.hash as string));
    for (const tag of u06) expect(applied.has(createHash("sha256").update(await readFile(`drizzle/${tag}.sql`, "utf8")).digest("hex")), tag).toBe(true);
    expect(applied.size).toBe(journal.entries.length);
  } finally { await database.close(); }
}, 300_000);
