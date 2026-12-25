import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";

// U01-01: every function the app role may run with its owner's rights (SECURITY DEFINER, row security applies to the owner's policies only) is listed in
// definer-functions.json with the test that reaches it, or one line saying why none does. A new function fails here until it is listed.
// The list shows that a test names the function or the server function calling it; it does not show that the test tries a foreign caller.
type Entry = string | { none: string };
const list = JSON.parse(readFileSync("tests/integration/definer-functions.json", "utf8")) as Record<string, Entry>;
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { f = await testDatabase(); }, 240_000);
afterAll(async () => { await f?.close(); });

it("lists exactly the definer functions the app role may call, as the database has them", async () => {
  const found = (await f.admin.query(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype and has_function_privilege('harvest_app', p.oid, 'execute') order by 1`)).rows.map((row) => row.proname as string);
  expect(Object.keys(list).sort()).toEqual(found.sort());
});

it("names a test that exists and still mentions the function, or gives a reason", () => {
  const faults: string[] = [];
  for (const [name, entry] of Object.entries(list)) {
    if (typeof entry !== "string") { if (entry.none.trim().length < 20) faults.push(`${name}: no reason`); continue; }
    const [file, via] = entry.split(" via "), path = `tests/integration/${file}`, word = via ?? name;
    if (!existsSync(path) || !new RegExp(`\\b${word}\\b`).test(readFileSync(path, "utf8"))) faults.push(`${name}: ${entry}`);
  }
  expect(faults).toEqual([]);
});
