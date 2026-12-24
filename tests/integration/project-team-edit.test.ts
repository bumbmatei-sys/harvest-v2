import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createCampaign, getCampaign, updateCampaignDetails } from "../../src/server/campaigns";
import { changeCampaignTeam, listCampaignTeam } from "../../src/server/campaign-team";
import { setCampaignStatus } from "../../src/server/campaign-wizard";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// A project made with quick create has no place, dates, time zone, structure or team: the screens must be able to give it all of them.
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, id: string;
beforeAll(async () => {
  noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "proj");
  id = (await createCampaign(f.db, people.owner, people.tenant, { name: "Harvest week", type: "custom_project" }, "quick-1")).id;
}, 240_000);
afterAll(async () => { vi.restoreAllMocks(); await f?.close(); });

it("lets owners and admins edit a quick-created project so it can be activated, and nobody else", async () => {
  await expect(setCampaignStatus(f.db, people.owner, people.tenant, id, { status: "active" })).rejects.toMatchObject({ status: 409 });
  const details = { name: "Harvest week", description: "Seven evenings.", place: "Riverside Park, Dayton", startDate: "2027-05-04", endDate: "2027-05-10", timeZone: "America/New_York" };
  for (const other of [people.member, people.viewer, people.outsider]) await expect(updateCampaignDetails(f.db, other, people.tenant, id, details)).rejects.toMatchObject({ status: 403 });
  await updateCampaignDetails(f.db, people.admin, people.tenant, id, details);
  expect(await getCampaign(f.db, people.owner, people.tenant, id)).toMatchObject({ cityRegion: "Riverside Park, Dayton", timeZone: "America/New_York", structure: "single", description: "Seven evenings." });
  expect(await setCampaignStatus(f.db, people.owner, people.tenant, id, { status: "active" })).toMatchObject({ status: "active" });
  // An active project keeps what activation needs.
  await expect(updateCampaignDetails(f.db, people.owner, people.tenant, id, { ...details, timeZone: null })).rejects.toMatchObject({ status: 409 });
  await expect(updateCampaignDetails(f.db, people.owner, people.tenant, id, { ...details, endDate: "2027-05-01" })).rejects.toBeTruthy();
});

it("makes the first team with the first person, and offers members only to who may change the team", async () => {
  const before = await listCampaignTeam(f.db, people.owner, people.tenant, id);
  expect(before.departments).toEqual([]);
  expect(before.candidates.map((person) => person.userId)).toEqual(expect.arrayContaining([people.owner, people.member]));
  expect(before.candidates.map((person) => person.userId)).not.toContain(people.viewer);
  await expect(changeCampaignTeam(f.db, people.owner, people.tenant, id, { action: "add", department: "volunteers", userId: people.member })).rejects.toMatchObject({ status: 404 });
  await changeCampaignTeam(f.db, people.owner, people.tenant, id, { action: "add", department: "volunteers", userId: people.member, teamName: "Volunteers" });
  await changeCampaignTeam(f.db, people.owner, people.tenant, id, { action: "setLeader", department: "volunteers", userId: people.member, leader: true });
  const after = await listCampaignTeam(f.db, people.owner, people.tenant, id);
  expect(after.departments).toEqual([{ key: "volunteers", placements: [{ userId: people.member, leader: true }] }]);
  expect(after.teams).toEqual([{ department: "volunteers", roleId: expect.any(String) }]);
  const seen = await listCampaignTeam(f.db, people.viewer, people.tenant, id);
  expect([seen.manage, seen.candidates, seen.teams]).toEqual([false, [], []]);
});

it("shows city and country as one line, clears the country with a new line, and never writes over a change", async () => {
  const made = await createCampaign(f.db, people.owner, people.tenant, { name: "Berlin week", type: "custom_project", country: "Germany", cityRegion: "Berlin" }, "quick-2");
  const details = { name: "Berlin week", description: null, place: "Berlin, Germany", startDate: null, endDate: null, timeZone: null };
  const stored = async () => { const row = await getCampaign(f.db, people.owner, people.tenant, made.id); return [row.cityRegion, row.country]; };
  await updateCampaignDetails(f.db, people.owner, people.tenant, made.id, { ...details, name: "Berlin week 2", was: { ...details } });
  expect(await stored()).toEqual(["Berlin", "Germany"]);
  // Somebody else saved since this person opened the drawer.
  await expect(updateCampaignDetails(f.db, people.admin, people.tenant, made.id, { ...details, place: "Paris, France", was: { ...details } })).rejects.toMatchObject({ status: 409 });
  await updateCampaignDetails(f.db, people.admin, people.tenant, made.id, { ...details, name: "Berlin week 2", place: "Paris, France", was: { ...details, name: "Berlin week 2" } });
  expect(await stored()).toEqual(["Paris, France", null]);
});

it("takes a new place of up to 200 characters, and keeps a longer line only when it is unchanged", async () => {
  const made = await createCampaign(f.db, people.owner, people.tenant, { name: "Long place", type: "custom_project", country: "c".repeat(100), cityRegion: "a".repeat(200) }, "quick-3");
  const line = `${"a".repeat(200)}, ${"c".repeat(100)}`;
  const details = { name: "Long place", description: null, place: line, startDate: null, endDate: null, timeZone: null };
  const save = (place: string, was = details) => updateCampaignDetails(f.db, people.owner, people.tenant, made.id, { ...details, place, was });
  const stored = async () => { const row = await getCampaign(f.db, people.owner, people.tenant, made.id); return [row.cityRegion, row.country]; };
  await save(line);
  expect(await stored()).toEqual(["a".repeat(200), "c".repeat(100)]);
  await expect(save("b".repeat(201))).rejects.toMatchObject({ status: 400, message: "The place can be up to 200 characters." });
  await save("b".repeat(200));
  expect(await stored()).toEqual(["b".repeat(200), null]);
});

it("moves a person in one step, keeping the leads choice where they already are", async () => {
  const change = (body: object) => changeCampaignTeam(f.db, people.owner, people.tenant, id, body);
  await change({ action: "add", department: "counseling", userId: people.member, teamName: "Counseling" });
  await change({ action: "move", department: "volunteers", to: "counseling", userId: people.member, leader: true });
  const view = await listCampaignTeam(f.db, people.owner, people.tenant, id);
  expect(view.departments).toEqual([{ key: "volunteers", placements: [] }, { key: "counseling", placements: [{ userId: people.member, leader: true }] }].sort((a, b) => view.departments.findIndex((item) => item.key === a.key) - view.departments.findIndex((item) => item.key === b.key)));
  await expect(change({ action: "move", department: "volunteers", to: "counseling", userId: people.member, leader: false })).rejects.toMatchObject({ status: 404 });
});

