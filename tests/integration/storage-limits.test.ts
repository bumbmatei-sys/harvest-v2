import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { createCampaign } from "../../src/server/campaigns";
import { createCommunity } from "../../src/server/communities";
import { createCommunityPictureUpload } from "../../src/server/community-pictures";
import { users } from "../../src/db/schema";
import { createUpload } from "../../src/server/files/service";
import { errorResponse } from "../../src/server/http";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { createWorkspace } from "../../src/server/workspaces";

// U01-12: what may be stored, per ministry in total and per person per day. The test lowers the values in the one place that holds them.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const storage = { presignUpload: async (key: string) => ({ url: key, method: "PUT" as const, headers: {} }) } as unknown as StorageAdapter;
const limits = (bytes: number, files: number) => f.admin.query(`create or replace function public.storage_limit_values(out ministry_bytes bigint, out person_files_per_day integer)
  language sql immutable set search_path = pg_catalog, pg_temp as 'select ${bytes}::bigint, ${files}'`);
const upload = (user: string, ministry: string, size = 100) => createUpload(f.db, storage, user, ministry, { name: "a.txt", mime: "text/plain", size, checksum: "a".repeat(64), visibility: "private" });
const refused = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  expect(error).not.toBeNull();
  const response = errorResponse(error);
  return [response.status, ((await response.json()) as { error: string }).error];
};
const age = (id: string, days: number, status: string) => f.admin.query("update files set created_at = now() - make_interval(days => $2), status = $3 where id = $1", [id, days, status]);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["sl-one", "sl-two"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "sl-one", "Fixture church", "church")).tenantId;
  other = (await createWorkspace(f.db, "sl-two", "Other church", "church")).tenantId;
}, 240_000);
afterAll(async () => { await f?.close(); });

it("stops a ministry at its total, across tables, and lets unfinished and blocked files go", async () => {
  await limits(250, 100);
  const first = await upload("sl-one", tenant), second = await upload("sl-one", tenant);
  expect(await refused(upload("sl-one", tenant))).toEqual([409, "This ministry's storage is full."]);
  // Another ministry has its own total.
  await upload("sl-two", other);
  // Never finished: gone after a day. Blocked: gone after 30 days. Kept files stay counted.
  await age(first.file.id, 2, "pending");
  const third = await upload("sl-one", tenant);
  await age(second.file.id, 10, "quarantined");
  expect((await refused(upload("sl-one", tenant)))[0]).toBe(409);
  await age(second.file.id, 31, "quarantined");
  await upload("sl-one", tenant);
  await age(third.file.id, 400, "ready");
  expect((await refused(upload("sl-one", tenant)))[0]).toBe(409);
  // Another table of the same ministry meets the same total (the row is made directly; its parents do not matter to the limit).
  const id = randomUUID();
  await expect(f.admin.query(`insert into reading_plan_cover_files(id,tenant_id,uploader_id,key,name,mime,size,checksum) values ($1::uuid,$2::uuid,'sl-one','workspaces/'||$2::uuid::text||'/reading-plans/covers/'||$1::uuid::text,'c.png','image/png',100,repeat('a',64))`, [id, tenant])).rejects.toThrow("STORAGE_MINISTRY_LIMIT");
});

it("stops a person at their daily count, in any ministry, until the day has passed", async () => {
  await limits(1_000_000, 100);
  await f.admin.query("delete from files");
  await limits(1_000_000, 2);
  await upload("sl-one", tenant);
  const last = await upload("sl-one", tenant);
  expect(await refused(upload("sl-one", tenant))).toEqual([429, "Today's upload limit is reached. Try again tomorrow."]);
  await upload("sl-two", other);
  await age(last.file.id, 2, "ready");
  await upload("sl-one", tenant);
});

it("lets a full ministry change a picture for one no larger, and nothing else", async () => {
  await limits(1_000_000, 100);
  await f.admin.query("delete from files");
  await f.admin.query("delete from reading_plan_cover_files");
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  const community = (await createCommunity(f.db, "sl-one", tenant, { name: "Fixture circle", slug: "sl-circle" })).id;
  const picture = (size: number) => createCommunityPictureUpload(f.db, "sl-one", { tenantId: tenant, communityId: community }, { kind: "cover", name: "c.png", mime: "image/png", size, checksum: "a".repeat(64) }, () => storage);
  const first = await picture(100);
  await limits(100, 100);
  // Not yet shown anywhere, so there is nothing to replace.
  expect((await refused(picture(100)))[0]).toBe(409);
  await f.admin.query("update community_picture_files set status = 'ready' where id = $1", [first.file.id]);
  await picture(100);
  await picture(40);
  expect((await refused(picture(101)))[0]).toBe(409);
  expect((await refused(upload("sl-one", tenant, 1)))[0]).toBe(409);
  vi.unstubAllEnvs();
});

it("counts the trip team's photos, which are stored in the database", async () => {
  await limits(1_000_000, 100);
  await f.admin.query("delete from files");
  await f.admin.query("delete from community_picture_files");
  const campaign = (await createCampaign(f.db, "sl-one", tenant, { name: "Fixture trip", type: "mission_trip" }, randomUUID())).id;
  const photo = (size: number) => f.admin.query("insert into blog_team_photos (tenant_id, campaign_id, user_id, mime, bytes) values ($1,$2,'sl-one','image/png', $3)", [tenant, campaign, Buffer.alloc(size, 1)]);
  await limits(300, 100);
  await photo(200);
  await expect(photo(101)).rejects.toThrow("STORAGE_MINISTRY_LIMIT");
  expect((await refused(upload("sl-one", tenant, 101)))[0]).toBe(409);
  await upload("sl-one", tenant, 100);
});

it("counts a person's never-finished uploads until they are finished or a month old", async () => {
  await limits(10_000_000, 1000);
  await f.admin.query("delete from files");
  await f.admin.query(`insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility, created_at)
    select n, $1::uuid, 'sl-one', 'workspaces/' || $1 || '/files/' || n, 'f', 'text/plain', 1, repeat('a', 64), 'pending', 'private', now() - interval '2 days'
    from (select gen_random_uuid() as n from generate_series(1, 100)) as made`, [tenant]);
  expect(await refused(upload("sl-one", tenant))).toEqual([429, "Too many uploads were started and not finished. Please try again later."]);
  // Somebody else is not touched, and finishing or a month's age frees the room.
  await upload("sl-two", other);
  await f.admin.query("update files set status = 'ready' where id = (select id from files where owner_id = 'sl-one' and status = 'pending' limit 1)");
  const made = await upload("sl-one", tenant);
  await age(made.file.id, 31, "pending");
  await upload("sl-one", tenant);
});
