// A reopened draft's files: the rights of opening the draft, only the files it names, and nothing for a file that is gone. Synthetic data only.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readDraftFiles, saveDraft } from "../../src/server/social/drafts";
import { testDatabase } from "../database";
import { depsFor, newFake, seedPeople, useTestKeys } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const signed: [string, number | undefined, string | undefined][] = [];
const storage = () => ({ presignDownload: async (key: string, _name: string, options?: { expiresIn?: number; inlineImage?: string }) => {
  signed.push([key, options?.expiresIn, options?.inlineImage]); return `https://files.example.invalid/${key}`; } });
const deps = depsFor(newFake());
const file = async (tenant: string, owner: string, name: string) => { const id = randomUUID();
  await f.admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata)
    values ($1,$2,$3,$4,$5,'image/png',1000,$6,'ready',true,$7)`, [id, tenant, owner, `workspaces/${tenant}/files/${id}`, name, id.replace(/-/g, "").padEnd(64, "0"), JSON.stringify({ width: 1080, height: 1080 })]);
  return id; };

beforeAll(async () => { useTestKeys(); f = await testDatabase(); p = await seedPeople(f, "draftfiles"); }, 240_000);
afterAll(async () => { await f?.close(); });

it("signs the draft's own files for someone who may open the draft, and nothing else", async () => {
  const shared = await file(p.tenant, p.owner, "shared.png"), part = await file(p.tenant, p.owner, "part.png"), own = await file(p.tenant, p.owner, "own.png"),
    unnamed = await file(p.tenant, p.owner, "unnamed.png");
  const draft = (await saveDraft(f.db, p.owner, p.tenant, { type: "post", content: "One", media: [{ fileId: shared }], thread: [{ text: "Two", media: [{ fileId: part }] }],
    connectionIds: [], variants: { instagram: { mode: "custom", content: "Own", media: [{ fileId: own }] } } }, deps)).draft.id;
  const { files } = await readDraftFiles(f.db, storage, p.admin, p.tenant, draft, deps);
  expect(files.map((item) => item.name).sort()).toEqual(["own.png", "part.png", "shared.png"]);
  expect(files.find((item) => item.id === shared)).toMatchObject({ mime: "image/png", width: 1080, url: `https://files.example.invalid/workspaces/${p.tenant}/files/${shared}` });
  expect(files.every((item) => !("key" in item))).toBe(true);
  expect(signed).toHaveLength(3);
  expect(signed.every(([key, expiresIn, inline]) => expiresIn === 300 && inline === "image/png" && !key.endsWith(unnamed))).toBe(true);

  signed.length = 0;
  for (const user of [p.member, p.viewer, p.outsider]) await expect(readDraftFiles(f.db, storage, user, p.tenant, draft, deps)).rejects.toMatchObject({ status: 404 });
  await expect(readDraftFiles(f.db, storage, p.outsider, p.other, draft, deps)).rejects.toMatchObject({ status: 404 });
  expect(signed).toEqual([]);

  await f.admin.query("update files set social_retired_at = now() where id = $1", [shared]);
  expect((await readDraftFiles(f.db, storage, p.owner, p.tenant, draft, deps)).files.map((item) => item.name).sort()).toEqual(["own.png", "part.png"]);
});
