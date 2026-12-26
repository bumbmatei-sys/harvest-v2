import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
vi.mock("../../src/server/storage", () => ({ openPrivateFile: async (key: string) => objects.has(key) ? new Response(objects.get(key)).body : null }));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { confirmUpload, createUpload, listFiles } from "../../src/server/files/service";
import { appQuery, applyAnswer, fileScanOn, runFileScans, signAnswer, verifiedAnswer } from "../../src/server/files/scan-gate";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// U01-13: the virus check with the PRETEND scanner, on the general upload path, as the app and worker roles under a restricted owner.
const objects = new Map<string, string>(), removed: string[] = [];
const storage = {
  presignUpload: async (key: string) => ({ url: key, method: "PUT" as const, headers: {} }),
  inspect: async (key: string) => sizes.get(key)!,
  presignDownload: async (key: string) => key,
} as unknown as StorageAdapter;
const sizes = new Map<string, { size: number; mime: string; checksum: string }>();
const remove = async (key: string) => { removed.push(key); objects.delete(key); };
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const worker = () => async (statement: string, values: unknown[]) => f.workerPool.query(statement, values);

beforeAll(async () => {
  vi.stubEnv("HARVEST_FILE_SCAN", "test");
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-file-scan-secret-0123456789");
  vi.stubEnv("FILES_REQUIRE_SCAN_PRIVATE", "false");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["scan-owner", "scan-member", "scan-other"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "scan-owner", "Scan ministry", "church")).tenantId;
  await putMember(f.db, "scan-owner", tenant, "scan-member@example.invalid", "member");
  await putMember(f.db, "scan-owner", tenant, "scan-other@example.invalid", "member");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

async function upload(content: string, visibility: "private" | "public" = "private", user = "scan-member") {
  const input = { name: "a.txt", mime: "text/plain", size: content.length, checksum: createHash("sha256").update(content).digest("hex"), visibility };
  const made = await createUpload(f.db, storage, user, tenant, input);
  const key = made.upload.url;
  objects.set(key, content);
  sizes.set(key, { size: input.size, mime: input.mime, checksum: input.checksum });
  const file = await confirmUpload(f.db, storage, user, tenant, made.file.id);
  return { file, key, checksum: input.checksum };
}
const status = async (key: string) => (await f.admin.query("select status from files where key=$1", [key])).rows[0].status as string;
const scan = async (key: string) => (await f.admin.query("select state, attempts, object_deleted_at is not null as deleted, round(extract(epoch from next_try - now())) as wait from file_scans where object_key=$1", [key])).rows[0];
const due = (key: string) => f.admin.query("update file_scans set next_try = now() where object_key=$1", [key]);
const signed = (key: string, checksum: string, verdict: "clean" | "infected", receipt = randomUUID()) => {
  const body = JSON.stringify({ key, checksum, verdict, receipt, at: Date.now() });
  return verifiedAnswer(body, signAnswer(body))!;
};

it("releases a clean file, blocks an infected one and removes its object, and holds a silent or failing one", async () => {
  const clean = await upload("plain words", "public");
  expect(clean.file).toMatchObject({ status: "ready", checking: false });
  const bad = await upload("harvest-scan:infected");
  expect(bad.file.status).toBe("quarantined");
  expect(removed).toEqual([]);
  // The app's storage deleter is not configured here, so the object waits for the worker.
  await runFileScans(worker(), undefined, remove);
  expect(removed).toEqual([bad.key]);
  expect(await scan(bad.key)).toMatchObject({ state: "infected", deleted: true });
  expect((await f.admin.query("select actor_id, metadata from audit_logs where action='file.scan.blocked'")).rows).toEqual([{ actor_id: null, metadata: {} }]);
  for (const marker of ["harvest-scan:silent", "harvest-scan:error"]) {
    const held = await upload(marker, "public");
    expect(held.file, marker).toMatchObject({ status: "uploaded", checking: true, publicUrl: null });
    expect(await scan(held.key), marker).toMatchObject({ state: "waiting", attempts: 0 });
  }
});

it("asks again after one minute, five, thirty, two hours and then daily, and gives up after seven days", async () => {
  const held = await upload("harvest-scan:silent again");
  for (const wait of [60, 300, 1800, 7200, 86_400, 86_400]) {
    await due(held.key);
    await runFileScans(worker(), undefined, remove);
    expect(Math.abs(Number((await scan(held.key)).wait) - wait), String(wait)).toBeLessThan(5);
  }
  await f.admin.query("update file_scans set created_at = now() - interval '6 days 23 hours' where object_key=$1", [held.key]);
  await runFileScans(worker(), undefined, remove);
  expect(await status(held.key)).toBe("uploaded");
  await f.admin.query("update file_scans set created_at = now() - interval '7 days' where object_key=$1", [held.key]);
  await runFileScans(worker(), undefined, remove);
  expect(await status(held.key)).toBe("quarantined");
  expect((await scan(held.key)).state).toBe("expired");
  // Blocked, but the object is kept 30 days and asked about daily: a scanner that was down costs nobody a file.
  expect(removed).not.toContain(held.key);
  await due(held.key);
  await runFileScans(worker(), undefined, remove);
  expect(Math.abs(Number((await scan(held.key)).wait) - 86_400)).toBeLessThan(5);
  const notices = (await f.db.transaction(async (tx) => { await tx.execute((await import("drizzle-orm")).sql`select set_config('app.user_id','scan-member',true)`); return tx.execute((await import("drizzle-orm")).sql`select state from public.file_scan_notices() where state='expired'`); })).rows;
  expect(notices).toHaveLength(1);
  // Opening the notices marks them read (file_scan_read), only for the person who reads.
  await (await import("../../src/server/event-notices")).readEventNotices(f.db, "scan-member", "all");
  expect((await f.admin.query("select count(*)::int as n from file_scans where uploader_id = 'scan-member' and state = 'expired' and read_at is null")).rows).toEqual([{ n: 0 }]);
  expect(await applyAnswer(appQuery(f.db), signed(held.key, held.checksum, "clean"), remove)).toBe("clean");
  expect(await status(held.key)).toBe("ready");
});

it("removes a never answered object after 30 days, and releases nothing after that", async () => {
  const held = await upload("harvest-scan:silent forever");
  await f.admin.query("update file_scans set created_at = now() - interval '8 days' where object_key=$1", [held.key]);
  await runFileScans(worker(), undefined, remove);
  await f.admin.query("update file_scans set decided_at = now() - interval '30 days' where object_key=$1", [held.key]);
  expect(await applyAnswer(appQuery(f.db), signed(held.key, held.checksum, "clean"), remove)).toBe("ignored");
  await runFileScans(worker(), undefined, remove);
  expect(removed).toContain(held.key);
  expect(await status(held.key)).toBe("quarantined");
});

it("is safe to answer twice, ignores an answer for another object, and blocks on infected after clean", async () => {
  const held = await upload("harvest-scan:silent once more");
  const yes = signed(held.key, held.checksum, "clean");
  expect(await applyAnswer(appQuery(f.db), signed(held.key, "another-checksum", "clean"), remove)).toBe("unknown");
  expect(await applyAnswer(appQuery(f.db), signed("another/key", held.checksum, "clean"), remove)).toBe("unknown");
  expect(await status(held.key)).toBe("uploaded");
  expect(await applyAnswer(appQuery(f.db), yes, remove)).toBe("clean");
  expect(await applyAnswer(appQuery(f.db), yes, remove)).toBe("repeat");
  expect(await status(held.key)).toBe("ready");
  expect(await applyAnswer(appQuery(f.db), signed(held.key, held.checksum, "infected"), remove)).toBe("blocked");
  expect(await status(held.key)).toBe("quarantined");
  expect(removed).toContain(held.key);
  expect(await applyAnswer(appQuery(f.db), signed(held.key, held.checksum, "clean"), remove)).toBe("ignored");
  expect(await status(held.key)).toBe("quarantined");
});

it("refuses a forged or stale answer", () => {
  const body = JSON.stringify({ key: "k", checksum: "c", verdict: "clean", receipt: "r", at: Date.now() });
  expect(verifiedAnswer(body, signAnswer(body))).not.toBeNull();
  expect(verifiedAnswer(body, "0".repeat(64))).toBeNull();
  expect(verifiedAnswer(body.replace("clean", "infected"), signAnswer(body))).toBeNull();
  expect(verifiedAnswer(body, signAnswer(body), Date.now() + 301_000)).toBeNull();
});

it("shows a held file to its uploader and the owners only, and gives neither role the table", async () => {
  const held = await upload("harvest-scan:silent and private");
  const sees = async (user: string) => (await listFiles(f.db, user, tenant)).some((file) => file.id === held.file.id);
  expect(await sees("scan-member")).toBe(true);
  expect(await sees("scan-owner")).toBe(true);
  expect(await sees("scan-other")).toBe(false);
  for (const pool of [f.pool, f.workerPool]) await expect(pool.query("select * from file_scans")).rejects.toThrow(/permission denied/);
  // Only the uploader opens a check for their object.
  await expect(f.db.execute((await import("drizzle-orm")).sql`select public.file_scan_open(${held.key}) as held`)).resolves.toMatchObject({ rows: [{ held: false }] });
});

it("is off unless the switch says test, and refused on staging and production", () => {
  expect(fileScanOn({ HARVEST_FILE_SCAN: "test", NODE_ENV: "test", HARVEST_ENV: "test" })).toBe(true);
  for (const env of [{}, { HARVEST_FILE_SCAN: "1" }, { HARVEST_FILE_SCAN: "test", NODE_ENV: "production" }, { HARVEST_FILE_SCAN: "test", HARVEST_ENV: "staging" },
    { HARVEST_FILE_SCAN: "test", HARVEST_ENV: "production" }]) expect(fileScanOn(env), JSON.stringify(env)).toBe(false);
});

// Each table has its own guards and the check's moves must pass all of them. Rows are made directly (no parents), then answered as the app and worker roles.
const under = (path: string) => (tenantId: string, parent: string, id: string) => `workspaces/${tenantId}/${path.replace("*", parent)}/${id}`;
const tables = [
  ["files", undefined, undefined, under("files")], ["community_files", "community_id", "cover", under("communities/*/files")],
  ["community_picture_files", "community_id", undefined, under("communities/*/picture")], ["campaign_files", "draft_id", "cover", under("campaign-drafts/*/files")],
  ["event_files", "event_id", "cover", under("events/*/files")], ["bio_files", "page_id", "photo", under("bio/*/files")],
  ["fundraising_files", "fundraising_id", "cover", under("fundraising/*/files")], ["reading_plan_cover_files", undefined, undefined, under("reading-plans/covers")],
] as const;
const asMember = (key: string) => f.db.transaction(async (tx) => {
  await tx.execute(sql`select set_config('app.user_id','scan-member',true)`);
  return tx.execute<{ held: boolean }>(sql`select public.file_scan_open(${key}) as held`);
});
async function stored(table: (typeof tables)[number], retired = false) {
  const [name, parentColumn, kind, path] = table, id = randomUUID(), parent = randomUUID(), checksum = createHash("sha256").update(id).digest("hex"), key = path(tenant, parent, id);
  const columns: Record<string, unknown> = { id, tenant_id: tenant, key, name: "a.png", mime: "image/png", size: 8, checksum, status: "uploaded",
    [name === "files" ? "owner_id" : "uploader_id"]: "scan-member", ...(parentColumn ? { [parentColumn]: parent } : {}), ...(kind ? { kind } : {}), ...(retired ? { retired_at: new Date() } : {}) };
  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    await client.query(`insert into ${name} (${Object.keys(columns).join(", ")}) values (${Object.keys(columns).map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(columns));
    await client.query("set session_replication_role = origin");
  } finally { client.release(); }
  expect((await asMember(key)).rows[0].held, name).toBe(true);
  const state = async () => (await f.admin.query(`select status from ${name} where id=$1`, [id])).rows[0].status as string;
  return { key, checksum, state };
}
const overdue = (key: string) => f.admin.query("update file_scans set created_at = now() - interval '8 days' where object_key=$1", [key]);
const silent = async () => null;

it.each(tables.map((table) => [table[0], table] as const))("releases, blocks and gives up on a file in %s", async (name, table) => {
  const one = await stored(table);
  expect(await applyAnswer(appQuery(f.db), signed(one.key, one.checksum, "clean"), remove), name).toBe("clean");
  expect(await one.state()).toBe("ready");
  expect(await applyAnswer(appQuery(f.db), signed(one.key, one.checksum, "infected"), remove)).toBe("blocked");
  expect(await one.state()).toBe("quarantined");
  const bad = await stored(table);
  expect(await applyAnswer(worker(), signed(bad.key, bad.checksum, "infected"), remove)).toBe("blocked");
  expect(await bad.state()).toBe("quarantined");
  const late = await stored(table);
  await overdue(late.key);
  await runFileScans(worker(), silent, remove);
  expect(await late.state()).toBe("quarantined");
  expect(await scan(late.key)).toMatchObject({ state: "expired", deleted: false });
  // Each table's guards also let a late clean answer release it.
  expect(await applyAnswer(worker(), signed(late.key, late.checksum, "clean"), remove)).toBe("clean");
  expect(await late.state()).toBe("ready");
});

it("ends the check of a retired file without changing it, and still removes a blocked object", async () => {
  const gone = await stored(tables[3], true), social = await stored(tables[0]);
  await f.admin.query("update files set social_upload = true, visibility = 'private', social_retired_at = now() where key=$1", [social.key]);
  for (const file of [gone, social]) {
    expect(await applyAnswer(appQuery(f.db), signed(file.key, file.checksum, "infected"), remove)).toBe("blocked");
    await runFileScans(worker(), silent, remove);
    expect(await file.state()).toBe("uploaded");
    expect(removed).toContain(file.key);
  }
});

it("lets no other hand release a project or giving-page cover, even with the flag set", async () => {
  for (const table of [tables[3], tables[6]]) {
    const file = await stored(table);
    const client = await f.pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.file_scan','on',true), set_config('app.tenant_id',$1,true), set_config('app.user_id','scan-owner',true)", [tenant]);
      const moved = await client.query(`update ${table[0]} set status='ready' where key=$1`, [file.key]).then((r) => r.rowCount, () => 0);
      expect(moved, table[0]).toBe(0);
    } finally { await client.query("rollback"); client.release(); }
  }
});

// Every place that can release an upload goes through the gate. A new one fails here until it does.
it("no upload path releases a file without the gate", () => {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(path) ? [path] : []; });
  const releases = /scanner\.scan\(|\.scan\(input\)|communityUploadReleased\(|\? "ready" : "quarantined"|status = "ready"/;
  const paths = [...walk("src/server"), ...walk("src/app/api")].filter((path) => releases.test(readFileSync(path, "utf8")) && !path.endsWith("files/scan-gate.ts") && !path.endsWith("files/scanner.ts"));
  expect(paths.sort()).toEqual(["campaign-wizard-cover", "community-files", "community-pictures", "event-covers", "files/service", "files/social-upload", "give-page", "link-in-bio-photo",
    "newsletter-campaigns/images", "reading-plan-covers"].map((name) => `src/server/${name}.ts`).sort());
  for (const path of paths) expect(readFileSync(path, "utf8"), path).toMatch(/holdForScan\(/);
  // The database's own release of a community file is reached only from that path.
  expect(walk("src").filter((path) => readFileSync(path, "utf8").includes("community_file_set_status"))).toEqual(["src/server/community-files.ts"]);
});
