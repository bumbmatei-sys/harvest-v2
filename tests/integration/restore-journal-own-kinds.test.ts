import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { journalRow } from "../../src/server/restore-journal/crypto";
import { markRestoredCopy, replayJournal } from "../../src/server/restore-journal/replay";
import { testDatabase } from "../database";

// 0308. For each own-item kind: a person removes it, an older copy of the database still holds it, and replay removes it there too. Synthetic ids only;
// rows are written with foreign keys off, since only the rows themselves matter.
const person = "own-kinds-person", church = randomUUID(), other = randomUUID(), item = randomUUID(), lesson = randomUUID();
type Kind = { kind: string; table: string; columns: string; rows: (key: string) => unknown[]; key: [string, string]; where: string };
const two = <T>(make: () => T): [T, T] => [make(), make()];
const kinds: Kind[] = [
  { kind: "own_home_church_deleted", table: "home_churches", columns: "user_id, tenant_id", rows: (key) => [key === "kept" ? "own-kinds-other" : person, key === "kept" ? other : church], key: [church, "kept"], where: "tenant_id::text" },
  { kind: "own_church_follow_deleted", table: "church_follows", columns: "user_id, tenant_id", rows: (key) => [person, key], key: [church, other], where: "tenant_id::text" },
  { kind: "own_minister_profile_deleted", table: "minister_profiles", columns: "user_id, id, display_name", rows: (key) => [key === other ? "own-kinds-other" : person, key, "Synthetic"], key: [randomUUID(), other], where: "id::text" },
  { kind: "own_discover_save_deleted", table: "discover_saves", columns: "user_id, resource_type, resource_id", rows: (key) => [person, "course", key], key: two(randomUUID), where: "resource_id::text" },
  { kind: "own_reminder_deleted", table: "personal_reminders", columns: "user_id, id, title, due_on", rows: (key) => [person, key, "Synthetic", "2026-12-24"], key: two(randomUUID), where: "id::text" },
  { kind: "own_pin_deleted", table: "personal_pins", columns: "user_id, item_type, item_id", rows: (key) => [person, "note", key], key: two(randomUUID), where: "item_id::text" },
  { kind: "own_note_folder_deleted", table: "note_folders", columns: "user_id, id, name", rows: (key) => [person, key, "Synthetic"], key: two(randomUUID), where: "id::text" },
  { kind: "own_lesson_note_deleted", table: "catalog_notes", columns: "tenant_id, item_id, lesson_id, user_id, body", rows: (key) => [church, item, key, person, "Synthetic"], key: [lesson, randomUUID()], where: "lesson_id::text" },
  { kind: "own_availability_deleted", table: "volunteer_availability", columns: "tenant_id, user_id, unavailable_date", rows: (key) => [church, person, key], key: ["2026-12-24", "2026-12-31"], where: "unavailable_date::text" },
];

let f: Awaited<ReturnType<typeof testDatabase>>, copy: Pool, look: Pool, name: string;
const folderNote = randomUUID();

async function raw(statements: [string, unknown[]][]) {
  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    for (const [statement, values] of statements) await client.query(statement, values);
  } finally { await client.query("set session_replication_role = origin").catch(() => undefined); client.release(); }
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await raw([
    ...[person, "own-kinds-other"].map((id): [string, unknown[]] => ["insert into users (id, name, email) values ($1, $1, $1 || '@example.invalid')", [id]]),
    ...kinds.flatMap((kind) => kind.key.map((key): [string, unknown[]] => {
      const values = kind.rows(key);
      return [`insert into ${kind.table} (${kind.columns}) values (${values.map((_, n) => `$${n + 1}`).join(", ")})`, values];
    })),
    ["insert into personal_notes (user_id, id, folder_id, title, body) values ($1, $2, $3, 'Synthetic', 'Synthetic')", [person, folderNote, kinds[6].key[0]]],
  ]);
  const source = (await f.admin.query("select current_database() as name")).rows[0].name as string;
  name = `harvest_test_copy_${randomBytes(6).toString("hex")}`;
  const server = new Pool({ connectionString: process.env.TEST_DATABASE_URL ?? f.admin.options.connectionString, max: 1 });
  for (let attempt = 0; ; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    try { await server.query(`create database ${name} template ${source} owner ${f.migrationOwner}`); break; }
    catch (error) { if ((error as { code?: string }).code !== "55006" || attempt > 30) throw error; }
  }
  await server.end();
  const url = new URL(f.admin.options.connectionString!);
  url.pathname = `/${name}`;
  copy = new Pool({ connectionString: url.toString(), max: 1, options: `-c role=${f.migrationOwner}` });
  look = new Pool({ connectionString: url.toString(), max: 1 });
}, 240_000);
afterAll(async () => {
  await copy?.end();
  await look?.end();
  if (name) await f.admin.query(`drop database ${name}`);
  await f?.close();
});

it("removes again on an older copy what the person had removed, for every kind, and nothing else", async () => {
  const restorePoint = new Date();
  // What happened afterwards: one of each removed. The folder's note is moved out first, as the app does.
  await f.admin.query("update personal_notes set folder_id = null where id = $1", [folderNote]);
  for (const kind of kinds) expect([kind.kind, (await f.admin.query(`delete from ${kind.table} where ${kind.where} = $1`, [kind.key[0]])).rowCount]).toEqual([kind.kind, 1]);
  const written = (await f.admin.query("select seq::int as seq, kind, tenant_id::text, scope_id, subject_id, into_id, purpose, channel, day::text from restore_journal order by seq")).rows.map((row) => journalRow.parse(row));
  expect(written.map((row) => row.kind)).toEqual(kinds.map((kind) => kind.kind));
  expect(written.every((row) => row.scope_id === person)).toBe(true);

  const client = await copy.connect();
  try {
    await markRestoredCopy(client, name, restorePoint);
    const result = await replayJournal(client, name, [], written);
    expect(result.blocked).toEqual({});
    expect(result.applied).toEqual(Object.fromEntries(kinds.map((kind) => [kind.kind, 1])));
  } finally { client.release(); }
  for (const kind of kinds) {
    const left = (await look.query(`select ${kind.where} as key from ${kind.table}`)).rows.map((row) => row.key);
    const expected = kind.table === "home_churches" ? [other] : [kind.key[1]];
    expect([kind.kind, left]).toEqual([kind.kind, expected]);
  }
  // The note that was in the removed folder is still there.
  expect((await look.query("select folder_id from personal_notes where id = $1", [folderNote])).rows).toEqual([{ folder_id: null }]);
});

it("leaves alone what the person made again after the day they removed it", async () => {
  const later = randomUUID();
  await look.query("insert into personal_reminders (user_id, id, title, due_on, created_at) values ($1, $2, 'Synthetic', '2026-12-24', now() + interval '2 days')", [person, later]);
  const client = await copy.connect();
  try {
    await markRestoredCopy(client, name, new Date());
    const result = await replayJournal(client, name, [], [{ seq: 1, kind: "own_reminder_deleted", tenant_id: null, scope_id: person, subject_id: later, into_id: null, purpose: null, channel: null, day: new Date().toISOString().slice(0, 10) }]);
    expect(result).toMatchObject({ absent: { own_reminder_deleted: 1 }, blocked: {} });
  } finally { client.release(); }
  expect((await look.query("select 1 from personal_reminders where id = $1", [later])).rows).toHaveLength(1);
});
