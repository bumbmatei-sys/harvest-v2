import { describe, afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase, bothOwners } from "../database";
import { changeBlogPostState, createBlogPost, publicBlogImage, saveBlogPost } from "../../src/server/blog";
import { readAlbum, saveAlbum, type ReadStored } from "../../src/server/blog-album";
import { addTeamPhoto, chooseTeamPhotos, readTeamPhoto, removeTeamPhoto, removeTeamPhotoAsStaff, teamAlbum, teamChoices, teamPhotoForStaff, teamTrips } from "../../src/server/blog-team";
import { appQuery, applyAnswer, signAnswer, verifiedAnswer } from "../../src/server/files/scan-gate";
import { createCampaign } from "../../src/server/campaigns";
import { changeCampaignTeam } from "../../src/server/campaign-team";
import { withTenant, withUser } from "../../src/server/tenancy";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// Photos from a trip's team (0393): only the team adds them, each person sees and removes their own, staff choose, and nothing is public before that.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
let spy: ReturnType<typeof noNetwork>;
let trip: string;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number; name?: string }) => error.status ?? (error.name === "ZodError" ? 400 : 500));
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// A JPEG that still says where it was taken (a comment segment).
const tagged = new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x08, 1, 2, 3, 4, 5, 6, 0xff, 0xd9]);
const read: ReadStored = async () => png;
const store = async () => {};
const add = (user: string, campaign = trip) => addTeamPhoto(f.db, user, p.tenant, campaign, png);
const project = async (name: string, type: "mission_trip" | "conference" = "mission_trip") => {
  const made = await createCampaign(f.db, p.owner, p.tenant, { name, type }, crypto.randomUUID());
  await changeCampaignTeam(f.db, p.owner, p.tenant, made.id, { action: "add", department: "volunteers", userId: p.member, teamName: `${name} team` });
  return made.id;
};

describe.each(bothOwners)("with %s", (_owner, ownerBypassesRowRules) => {
beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase({ migrationOwner: true, ownerBypassesRowRules });
  p = await seedPeople(f, "trp");
  trip = await project("Water wells trip");
  // Someone who serves without being a member of the ministry: on the team by their account.
  await f.admin.query("insert into volunteers(tenant_id, role_id, account_id, start_date) select $1, id, $2, current_date from volunteer_roles where tenant_id=$1 and campaign_id=$3", [p.tenant, p.outsider, trip]);
}, 240_000);
afterAll(async () => { expect(spy).not.toHaveBeenCalled(); spy?.mockRestore(); await f?.close(); });

it("lets only the trip's team add photos, and shows each person their own", async () => {
  expect((await teamTrips(f.db, p.member)).map((row) => row.name)).toEqual(["Water wells trip"]);
  expect((await teamTrips(f.db, p.outsider)).map((row) => row.campaignId)).toEqual([trip]);
  expect(await teamTrips(f.db, p.admin)).toEqual([]);
  const mine = (await add(p.member)).id, theirs = (await add(p.outsider)).id;
  expect((await teamAlbum(f.db, p.member, p.tenant, trip)).photos).toEqual([{ id: mine }]);
  expect((await teamAlbum(f.db, p.outsider, p.tenant, trip)).photos).toEqual([{ id: theirs }]);
  expect((await readTeamPhoto(f.db, p.member, p.tenant, trip, mine)).mime).toBe("image/png");
  for (const [user, photo] of [[p.member, theirs], [p.outsider, mine], [p.viewer, mine]] as const) {
    expect(await status(readTeamPhoto(f.db, user, p.tenant, trip, photo))).toBe(404);
    expect(await status(removeTeamPhoto(f.db, user, p.tenant, trip, photo))).toBe(404);
  }
  // Not on the team: the owner and an admin too.
  for (const user of [p.owner, p.admin]) {
    expect(await status(add(user))).toBe(404);
    expect(await status(teamAlbum(f.db, user, p.tenant, trip))).toBe(404);
  }
  expect(await status(addTeamPhoto(f.db, p.member, p.tenant, trip, tagged))).toBe(400);
  expect(await status(addTeamPhoto(f.db, p.member, p.tenant, trip, new Uint8Array([1, 2, 3])))).toBe(400);
  expect(await status(add(p.member, await project("A conference", "conference")))).toBe(404);
  // The table itself gives a team member nothing; only the functions do.
  for (const user of [p.member, p.viewer]) expect((await withTenant(f.db, user, p.tenant, "workspace:read", (tx) => tx.execute(sql`select id from blog_team_photos`))).rows).toEqual([]);
  expect((await withUser(f.db, p.outsider, (tx) => tx.execute(sql`select id from blog_team_photos`))).rows).toEqual([]);
});

it("lets staff choose what appears, keeps it private until the report is published, and takes it out when its owner removes it", async () => {
  const draft = await createBlogPost(f.db, p.owner, p.tenant, undefined, trip);
  const post = await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: draft.version, title: "Team week", slug: "team-week", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We went." }] }] } });
  const choices = await teamChoices(f.db, p.owner, p.tenant, post.id);
  expect(choices.map((row) => [row.by, row.chosen])).toEqual([["trp-member", false], ["trp-outsider", false]]);
  expect((await teamPhotoForStaff(f.db, p.owner, p.tenant, post.id, choices[0].id)).mime).toBe("image/png");
  for (const user of [p.member, p.viewer, p.outsider]) {
    expect(await status(teamChoices(f.db, user, p.tenant, post.id))).toBe(404);
    expect(await status(teamPhotoForStaff(f.db, user, p.tenant, post.id, choices[0].id))).toBe(404);
  }
  const rev = (await readAlbum(f.db, p.owner, p.tenant, post.id)).rev;
  const album = await chooseTeamPhotos(f.db, p.owner, p.tenant, post.id, { chosen: choices.map((row) => row.id), rev }, store, read);
  expect(album.photos).toHaveLength(2);
  const handle = (await f.admin.query("select handle from blog_settings where tenant_id=$1", [p.tenant])).rows[0].handle as string;
  expect(await publicBlogImage(f.db, handle, album.photos[0].fileId)).toBeNull();
  await changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "publish", version: post.version, namesChecked: true });
  expect(await publicBlogImage(f.db, handle, album.photos[0].fileId)).not.toBeNull();
  // Unchosen again, it leaves the album; the writer's own list is otherwise kept.
  const fewer = await chooseTeamPhotos(f.db, p.owner, p.tenant, post.id, { chosen: [choices[0].id], rev: album.rev }, store, read);
  expect(fewer.photos.map((photo) => photo.fileId)).toEqual([album.photos[0].fileId]);
  await removeTeamPhoto(f.db, p.member, p.tenant, trip, choices[0].id);
  expect((await readAlbum(f.db, p.owner, p.tenant, post.id)).photos).toEqual([]);
  expect(await publicBlogImage(f.db, handle, album.photos[0].fileId)).toBeNull();
  // A list changed meanwhile is refused.
  await expect(chooseTeamPhotos(f.db, p.owner, p.tenant, post.id, { chosen: [choices[1].id], rev: "0".repeat(32) }, store, read)).rejects.toMatchObject({ status: 409 });
  await saveAlbum(f.db, p.owner, p.tenant, post.id, { rev: (await readAlbum(f.db, p.owner, p.tenant, post.id)).rev, photos: [] }, read);
});

/** A published report whose album and cover are one team photo. */
async function published(user: string, slug: string) {
  const id = (await add(user)).id;
  const draft = await createBlogPost(f.db, p.owner, p.tenant, undefined, trip);
  const post = await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: draft.version, title: slug, slug, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We went." }] }] } });
  const album = await chooseTeamPhotos(f.db, p.owner, p.tenant, post.id, { chosen: [id], rev: (await readAlbum(f.db, p.owner, p.tenant, post.id)).rev }, store, read);
  const file = album.photos[0].fileId;
  const covered = await saveBlogPost(f.db, p.owner, p.tenant, post.id, { version: post.version, title: slug, slug, coverFileId: file, shareFileId: file });
  await changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "publish", version: covered.version, namesChecked: true });
  const handle = (await f.admin.query("select handle from blog_settings where tenant_id=$1", [p.tenant])).rows[0].handle as string;
  expect(await publicBlogImage(f.db, handle, file)).not.toBeNull();
  const gone = async () => {
    expect(await publicBlogImage(f.db, handle, file)).toBeNull();
    expect((await readAlbum(f.db, p.owner, p.tenant, post.id)).photos).toEqual([]);
    expect((await f.admin.query("select cover_file_id, share_file_id, status from blog_posts where id=$1", [post.id])).rows[0]).toEqual({ cover_file_id: null, share_file_id: null, status: "published" });
  };
  return { id, post: post.id, file, gone };
}

it("takes a removed photo out of a published report, its cover too; owners and admins may remove any, nobody else", async () => {
  const own = await published(p.member, "own-cover");
  await removeTeamPhoto(f.db, p.member, p.tenant, trip, own.id);
  await own.gone();
  const theirs = await published(p.outsider, "staff-removes");
  for (const user of [p.member, p.viewer, p.outsider]) expect(await status(removeTeamPhotoAsStaff(f.db, user, p.tenant, theirs.post, theirs.id))).toBe(404);
  expect((await teamChoices(f.db, p.admin, p.tenant, theirs.post)).every((row) => row.removable)).toBe(true);
  await removeTeamPhotoAsStaff(f.db, p.admin, p.tenant, theirs.post, theirs.id);
  await theirs.gone();
  expect((await f.admin.query("select count(*)::int as n from audit_logs where action='blog.team_photo.remove' and target_id=$1", [theirs.id])).rows[0].n).toBe(1);
  // Taken back while staff were choosing it: it does not get into the album.
  const late = (await add(p.member)).id;
  const draft = await createBlogPost(f.db, p.owner, p.tenant, undefined, trip);
  const rev = (await readAlbum(f.db, p.owner, p.tenant, draft.id)).rev;
  await expect(chooseTeamPhotos(f.db, p.owner, p.tenant, draft.id, { chosen: [late], rev }, async () => { await removeTeamPhoto(f.db, p.member, p.tenant, trip, late); }, read)).rejects.toMatchObject({ status: 404 });
  expect((await readAlbum(f.db, p.owner, p.tenant, draft.id)).photos).toEqual([]);
});

it("ends adding with the team, the project or a closing ministry, but keeps the person's own to see and remove", async () => {
  const short = await project("Short trip");
  for (let n = 0; n < 40; n++) await add(p.member, short);
  expect(await status(add(p.member, short))).toBe(409);
  await f.admin.query("update volunteers set end_date = current_date - 1, start_date = current_date - 2 where tenant_id=$1 and user_id=$2 and role_id in (select id from volunteer_roles where campaign_id=$3)", [p.tenant, p.member, short]);
  const left = await teamAlbum(f.db, p.member, p.tenant, short);
  expect([left.canAdd, left.photos.length]).toEqual([false, 40]);
  expect(await status(add(p.member, short))).toBe(404);
  expect((await readTeamPhoto(f.db, p.member, p.tenant, short, left.photos[0].id)).mime).toBe("image/png");
  await removeTeamPhoto(f.db, p.member, p.tenant, short, left.photos[0].id);
  expect((await teamTrips(f.db, p.member)).find((row) => row.campaignId === short)?.photos).toBe(39);
  // Deleting a project keeps a published report's photos; archiving ends adding only.
  const kept = (await add(p.outsider)).id;
  await f.admin.query("update campaigns set archived_at = now() where tenant_id=$1 and id=$2", [p.tenant, trip]);
  expect(await status(add(p.outsider))).toBe(404);
  expect((await teamAlbum(f.db, p.outsider, p.tenant, trip)).photos.map((photo) => photo.id)).toContain(kept);
  await f.admin.query("update campaigns set archived_at = null where tenant_id=$1 and id=$2", [p.tenant, trip]);
  await f.admin.query("insert into ministry_closings(tenant_id, closed_by) values ($1, $2)", [p.tenant, p.owner]);
  expect(await status(add(p.outsider))).toBe(404);
  await f.admin.query("delete from ministry_closings where tenant_id=$1", [p.tenant]);
});

it("leaves published reports with the account, and is part of Download my data", async () => {
  const report = await published(p.member, "account-goes");
  const [{ v }] = (await withUser(f.db, p.member, (tx) => tx.execute<{ v: unknown }>(sql`select public.account_export() as v`))).rows;
  expect(JSON.stringify(v)).toContain("tripPhotos");
  expect((await withUser(f.db, p.member, (tx) => tx.execute<{ v: { outcome: string } }>(sql`select public.account_delete('DELETE') as v`))).rows[0].v.outcome).toBe("deleted");
  expect((await f.admin.query("select count(*)::int as n from blog_team_photos where user_id=$1", [p.member])).rows[0].n).toBe(0);
  await report.gone();
});

it("sends a chosen photo's copy through the virus check, and puts it in the report only once it passed", async () => {
  vi.stubEnv("HARVEST_FILE_SCAN", "test");
  vi.stubEnv("BETTER_AUTH_SECRET", "s".repeat(40));
  try {
    await f.admin.query("delete from blog_team_photos where campaign_id = $1", [trip]);
    const campaign = trip;
    await addTeamPhoto(f.db, p.outsider, p.tenant, campaign, png);
    const draft = await createBlogPost(f.db, p.owner, p.tenant, undefined, campaign);
    await saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: draft.version, title: "Checked week", slug: "checked-week", body: { type: "doc", content: [] } });
    const [choice] = await teamChoices(f.db, p.owner, p.tenant, draft.id);
    const choose = async () => chooseTeamPhotos(f.db, p.owner, p.tenant, draft.id, { chosen: [choice!.id], rev: (await readAlbum(f.db, p.owner, p.tenant, draft.id)).rev }, store, read);
    expect(await status(choose())).toBe(409);
    const { rows: [held] } = await f.admin.query("select s.object_key, s.checksum, f.status from file_scans s join files f on f.key = s.object_key order by s.created_at desc limit 1");
    expect(held.status).toBe("uploaded");
    const body = JSON.stringify({ key: held.object_key, checksum: held.checksum, verdict: "clean", receipt: crypto.randomUUID(), at: Date.now() });
    expect(await applyAnswer(appQuery(f.db), verifiedAnswer(body, signAnswer(body))!)).toBe("clean");
    expect((await choose()).photos).toHaveLength(1);
  } finally { vi.unstubAllEnvs(); }
});
});
