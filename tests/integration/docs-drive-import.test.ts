import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import type { OfficeDeps } from "../../src/server/office-provider/connections";
import { FakeOfficeProvider } from "../../src/server/office-provider/fake-provider";
import { OfficeMailReview } from "../../src/server/office-provider/review";
import { runOffice } from "../../src/server/office-provider/service";
import { driveImportAvailable, importFromDrive, searchDriveFiles } from "../../src/server/docs-drive-import";
import { driveMime } from "../../src/lib/docs-drive-import";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, spy: ReturnType<typeof noNetwork>;
const now = () => new Date("2026-12-11T12:00:00Z");
const credential = { secret: "drive-import-secret" };
const provider = new FakeOfficeProvider(credential.secret, now, true);
const deps: OfficeDeps = { now, provider, credential, review: new OfficeMailReview(now), fileExports: true };
const canary = "provider-file-ref-canary";
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
let mine: string, adminConnection: string;

async function connect(actor: string, tenant = people.tenant) {
  const started = await runOffice(f.db, actor, tenant, { action: "startConnect", input: { kind: "files", platform: "google", noticeVersion: 1 } }, deps);
  if (!("attemptId" in started)) throw new Error("expected attempt");
  const done = await runOffice(f.db, actor, tenant, { action: "finishConnect", input: { attemptId: started.attemptId } }, deps);
  if (!("connection" in done) || !done.connection) throw new Error("expected connection");
  const { rows: [row] } = await f.admin.query("select external_account_ref, profile_ref from office_connections where id=$1", [done.connection.id]);
  return { id: done.connection.id as string, account: { kind: "files" as const, platform: "google" as const, ref: row.external_account_ref as string, profileRef: row.profile_ref as string } };
}
const body = (extra: object = {}) => ({ connectionId: mine, fileRef: "sample-doc", requestKey: randomUUID(), ...extra });

beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "dri");
  const owner = await connect(people.owner);
  mine = owner.id;
  provider.seed(credential, owner.account, {
    files: [
      { ref: "sample-doc", name: "Service plan", kind: "file", parentRef: null, mimeType: driveMime.googleDoc, size: null, webUrl: null, modifiedAt: "2026-12-01T10:00:00.000Z" },
      { ref: "sample-sheet", name: "Volunteer rota", kind: "file", parentRef: null, mimeType: driveMime.googleSheet, size: null, webUrl: null },
      { ref: canary, name: "Canary notes", kind: "file", parentRef: null, mimeType: driveMime.word, size: null, webUrl: null },
      { ref: "big", name: "Big", kind: "file", parentRef: null, mimeType: driveMime.googleDoc, size: null, webUrl: null },
      { ref: "photo", name: "Photo.png", kind: "file", parentRef: null, mimeType: "image/png", size: 10, webUrl: null },
      { ref: "folder", name: "Folder", kind: "folder", parentRef: null, mimeType: null, size: null, webUrl: null },
    ],
    exports: {
      "sample-doc": { format: "html", text: "<h1>Service plan</h1><p>Welcome <script>alert(1)</script></p>" },
      "sample-sheet": { format: "csv", text: "Name,Role\nA,Greeter\n" },
      [canary]: { format: "html", text: "<p>Canary body</p>" },
      big: { format: "html", text: "<p>" + "a".repeat(5 * 1024 * 1024 + 1) + "</p>" },
    },
  });
  // An admin may use Office files but has no drive connected yet: the same 404, and no Import from drive.
  expect(await status(searchDriveFiles(f.db, people.admin, people.tenant, {}, deps))).toBe(404);
  expect(await driveImportAvailable(f.db, people.admin, people.tenant, deps)).toBe(false);
  adminConnection = (await connect(people.admin)).id;
}, 120_000);
afterAll(async () => { try { expect(spy).not.toHaveBeenCalled(); } finally { spy?.mockRestore(); await f?.close(); } });

it("searches only the person's own documents and spreadsheets", async () => {
  const all = await searchDriveFiles(f.db, people.owner, people.tenant, {}, deps);
  expect(all.sources).toEqual([{ connectionId: mine, platform: "google" }]);
  expect(all.items.map((item) => [item.name, item.kind])).toEqual([["Service plan", "document"], ["Volunteer rota", "spreadsheet"], ["Canary notes", "document"], ["Big", "document"]]);
  expect(all.items[0]).toMatchObject({ connectionId: mine, ref: "sample-doc", modifiedAt: "2026-12-01T10:00:00.000Z" });
  const found = await searchDriveFiles(f.db, people.owner, people.tenant, { q: "rota" }, deps);
  expect(found.items.map((item) => item.name)).toEqual(["Volunteer rota"]);
  // The admin's own drive is the demo drive: its document and spreadsheet only, never the owner's files.
  const theirs = await searchDriveFiles(f.db, people.admin, people.tenant, {}, deps);
  expect(theirs.items.every((item) => item.connectionId === adminConnection)).toBe(true);
  expect(theirs.items.map((item) => item.name)).toEqual(["Service plan", "Volunteer rota"]);
});

it("answers a neutral 404 to everyone else", async () => {
  // Member and viewer (no Office files), outsider (another ministry), a malformed ministry, no deps.
  for (const actor of [people.member, people.viewer, people.outsider]) {
    expect(await status(searchDriveFiles(f.db, actor, people.tenant, {}, deps)), actor).toBe(404);
    expect(await status(importFromDrive(f.db, actor, people.tenant, body(), deps)), actor).toBe(404);
    expect(await driveImportAvailable(f.db, actor, people.tenant, deps)).toBe(false);
  }
  expect(await status(importFromDrive(f.db, people.owner, "not-a-uuid", body(), deps))).toBe(404);
  expect(await status(importFromDrive(f.db, people.owner, people.tenant, body(), null))).toBe(404);
  // The owner of the other ministry is not a member here; the owner here has no connection in the other ministry.
  expect(await status(searchDriveFiles(f.db, people.owner, people.other, {}, deps))).toBe(404);
  expect(await status(importFromDrive(f.db, people.owner, people.other, body(), deps))).toBe(404);
  // Another person's connection, even an admin's in the same ministry.
  expect(await status(importFromDrive(f.db, people.admin, people.tenant, body(), deps))).toBe(404);
  expect(await status(importFromDrive(f.db, people.owner, people.tenant, body({ connectionId: adminConnection }), deps))).toBe(404);
  // A file the drive does not have, and files that are not documents or spreadsheets.
  for (const fileRef of ["missing", "photo", "folder"]) expect(await status(importFromDrive(f.db, people.owner, people.tenant, body({ fileRef }), deps)), fileRef).toBe(404);
  expect(await driveImportAvailable(f.db, people.owner, people.tenant, deps)).toBe(true);
  expect(await driveImportAvailable(f.db, people.owner, people.tenant, null)).toBe(false);
});

it("creates one private doc owned by the importer, once per request key", async () => {
  const requestKey = randomUUID();
  const first = await importFromDrive(f.db, people.owner, people.tenant, body({ requestKey }), deps);
  const again = await importFromDrive(f.db, people.owner, people.tenant, body({ requestKey }), deps);
  if (first.state !== "imported") throw new Error("expected import");
  expect(again).toEqual(first);
  const { rows: made } = await f.admin.query("select id, title, kind, owner_id, visibility from docs where tenant_id=$1 and title='Service plan'", [people.tenant]);
  expect(made).toEqual([{ id: first.id, title: "Service plan", kind: "document", owner_id: people.owner, visibility: "private" }]);
  const { rows: [page] } = await f.admin.query("select content from doc_pages where doc_id=$1", [first.id]);
  expect(JSON.stringify(page.content)).not.toContain("alert");
  expect(page.content.content.map((node: { type: string }) => node.type)).toEqual(["heading", "paragraph"]);
  // Concurrent requests with one key still make one doc.
  const key = randomUUID();
  const both = await Promise.all([0, 1].map(() => importFromDrive(f.db, people.owner, people.tenant, body({ fileRef: "sample-sheet", requestKey: key }), deps)));
  expect(both[0]).toEqual(both[1]);
  const { rows: sheets } = await f.admin.query("select d.id, p.content from docs d join doc_pages p on p.doc_id=d.id where d.tenant_id=$1 and d.title='Volunteer rota'", [people.tenant]);
  expect(sheets).toHaveLength(1);
  expect(sheets[0].content.content[0].type).toBe("table");
});

it("keeps nothing from the provider beyond the new doc", async () => {
  const result = await importFromDrive(f.db, people.owner, people.tenant, body({ fileRef: canary }), deps);
  if (result.state !== "imported") throw new Error("expected import");
  const { rows: audits } = await f.admin.query("select action, target_id, metadata from audit_logs where tenant_id=$1 and target_id=$2", [people.tenant, result.id]);
  expect(audits).toEqual([{ action: "docs.import", target_id: result.id, metadata: { docId: result.id, mode: "drive", source: "googleDrive", requestKey: expect.any(String) } }]);
  // The provider file reference appears nowhere in the database.
  const { rows: tables } = await f.admin.query("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'");
  for (const { table_name: table } of tables) {
    const { rows } = await f.admin.query(`select count(*)::int as n from public."${table}" t where t::text like $1`, [`%${canary}%`]);
    expect(rows[0].n, table).toBe(0);
  }
});

it("refuses an export over the size limit, and stays off without the switch", async () => {
  const big = importFromDrive(f.db, people.owner, people.tenant, body({ fileRef: "big" }), deps);
  await expect(big).rejects.toMatchObject({ status: 400, message: "This file is too large to import (up to 5 MB)." });
  expect(await importFromDrive(f.db, people.owner, people.tenant, body(), { ...deps, fileExports: undefined })).toEqual({ state: "disabled" });
  const { rows } = await f.admin.query("select count(*)::int as n from docs where tenant_id=$1 and title='Big'", [people.tenant]);
  expect(rows[0].n).toBe(0);
});
