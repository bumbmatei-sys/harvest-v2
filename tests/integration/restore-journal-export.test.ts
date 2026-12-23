import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { openBatch } from "@/server/restore-journal/crypto";
import { directoryStore, exportJournal } from "@/server/restore-journal/export";
import { runRetentionWorker } from "@/server/retention-jobs";
import { createPool } from "@/db/pool";
import { testDatabase } from "../database";

// 0306 (U01-11): records leave the database, by export or by age. Synthetic ids only.
vi.mock("server-only", () => ({}));

const key = Buffer.alloc(32, 7);
let f: Awaited<ReturnType<typeof testDatabase>>, root: string;

beforeAll(async () => { f = await testDatabase({ migrationOwner: true }); root = await mkdtemp(join(tmpdir(), "harvest-journal-")); }, 240_000);
afterAll(async () => { await f?.close(); await rm(root, { recursive: true, force: true }); });
beforeEach(async () => { await f.admin.query("delete from restore_journal"); });

const add = (subject: string, daysAgo = 0) => f.admin.query(
  "insert into restore_journal (kind, subject_id, day) values ('account_deleted', $1, (now() at time zone 'UTC')::date - $2::int)", [subject, daysAgo]);
const left = async () => (await f.admin.query("select subject_id from restore_journal order by seq")).rows.map((row) => row.subject_id as string);

it("stores the rows encrypted and only then removes them", async () => {
  await add("synthetic-one"); await add("synthetic-two"); await add("synthetic-three");
  const folder = join(root, "stored"), store = directoryStore(folder);
  expect(await exportJournal(f.workerPool, store, key, 2)).toEqual({ exported: 3 });
  expect(await left()).toEqual([]);
  const objects = await store.list();
  expect(objects).toHaveLength(2);
  const contents = await Promise.all(objects.map(async ({ name }) => openBatch(key, name, await store.get(name))));
  expect(contents.flatMap((content) => content.rows.map((row) => row.subject_id)).toSorted()).toEqual(["synthetic-one", "synthetic-three", "synthetic-two"]);
  for (const { name } of objects) expect((await store.get(name)).toString("latin1")).not.toContain("synthetic-");
  // Neither a wrong key nor a renamed object opens.
  const [first, second] = objects;
  expect(() => openBatch(Buffer.alloc(32, 8), first.name, Buffer.alloc(40))).toThrow();
  await expect(store.get(first.name).then((bytes) => openBatch(key, second.name, bytes))).rejects.toThrow();
  await expect(store.put(first.name, Buffer.from("other"))).rejects.toMatchObject({ code: "EEXIST" });
});

it("keeps every row when the upload fails", async () => {
  await add("synthetic-kept");
  await expect(exportJournal(f.workerPool, { put: async () => { throw new Error("SYNTHETIC_UPLOAD"); } }, key)).rejects.toThrow("SYNTHETIC_UPLOAD");
  expect(await left()).toEqual(["synthetic-kept"]);
});

it("leaves rows another export holds, so two runs at once never lose one", async () => {
  await add("synthetic-held"); await add("synthetic-free");
  const other = createPool(f.workerURL, 1), holder = await other.connect();
  try {
    await holder.query("begin");
    await holder.query("select public.restore_journal_claim(1)");
    expect(await exportJournal(f.workerPool, directoryStore(join(root, "overlap")), key)).toEqual({ exported: 1 });
    await holder.query("rollback");
  } finally { holder.release(); await other.end(); }
  expect(await left()).toEqual(["synthetic-held"]);
});

it("removes records after 30 days whether or not they were exported, in the daily retention run", async () => {
  await add("synthetic-old", 45); await add("synthetic-thirty-one", 31); await add("synthetic-thirty", 30); await add("synthetic-today");
  const lines: string[] = [];
  const code = await runRetentionWorker("run", { NODE_ENV: "test", RETENTION_JOBS_ENABLED: "1", WORKER_DATABASE_URL: f.workerURL }, createPool,
    { log: (line: string) => lines.push(line), error: (line: string) => lines.push(line) });
  expect(code, lines.join("\n")).toBe(0);
  expect(JSON.parse(lines[0]).restoreRecordsRemoved).toBe(2);
  expect(await left()).toEqual(["synthetic-thirty", "synthetic-today"]);
});

it("reports a failed removal, still watches the other rules, and fails the run", async () => {
  await f.admin.query("alter function public.restore_journal_expire() rename to restore_journal_expire_away");
  const lines: string[] = [];
  try {
    const code = await runRetentionWorker("run", { NODE_ENV: "test", RETENTION_JOBS_ENABLED: "1", WORKER_DATABASE_URL: f.workerURL }, createPool,
      { log: (line: string) => lines.push(line), error: (line: string) => lines.push(line) });
    expect(code).toBe(1);
    const output = JSON.parse(lines[0]);
    expect(output.runs).toContainEqual(expect.objectContaining({ rule: "restore_journal_expiry", errorCode: "database_error" }));
    expect(output.rules.length).toBeGreaterThan(0);
  } finally { await f.admin.query("alter function public.restore_journal_expire_away() rename to restore_journal_expire"); }
});

it("is closed to the application and to anything that is not the worker login", async () => {
  for (const query of ["select public.restore_journal_expire()", "select public.restore_journal_claim(10)", "select public.restore_journal_confirm(array[1]::bigint[])", "select * from restore_epoch"])
    await expect(f.pool.query(query), query).rejects.toMatchObject({ code: "42501" });
  await expect(f.admin.query("select public.restore_journal_expire()")).rejects.toMatchObject({ code: "42501" });
});
