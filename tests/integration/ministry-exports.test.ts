import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createCampaign } from "../../src/server/campaigns";
import { createCommunity } from "../../src/server/communities";
import { rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { exportEvents, exportFormAnswers, exportProjects } from "../../src/server/ministry-exports";
import { boardKeys } from "../../src/lib/campaign-boards";
import { createCampaignTask } from "../../src/server/campaign-boards";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const rows = (body: string) => body.replace("\uFEFF", "").trim().split("\r\n");
const audits = async (action: string) => (await f.admin.query("select tenant_id, actor_id, metadata from audit_logs where action=$1", [action])).rows;

async function event(owner: string, tenant: string, title: string) {
  const id = randomUUID();
  await saveEvent(f.db, owner, tenant, id, { version: 0, title, description: "Synthetic.", timeZone: "UTC", startsAt: when(600), endsAt: when(700), capacity: 40, joinUrl: null, location: null, reminderMinutes: null });
  await transitionEvent(f.db, owner, tenant, id, { action: "publish", version: 1 });
  return id;
}

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "exports");
  for (const [tenant, owner, name] of [[people.tenant, people.owner, "=Roof"], [people.other, people.outsider, "Theirs"]] as const) {
    const project = (await createCampaign(f.db, owner, tenant, { name, type: "conference" }, randomUUID())).id;
    await createCampaignTask(f.db, owner, tenant, project, { board: boardKeys[0], title: `${name} task`, notes: "Private detail", assigneeId: owner });
  }
  await createCampaign(f.db, people.owner, people.tenant, { name: "Empty one", type: "conference" }, randomUUID());
  const circle = (await createCommunity(f.db, people.owner, people.tenant, { name: "Export circle", slug: "export-circle" })).id;
  await f.admin.query("update communities set status='published' where id=$1", [circle]);
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,status) values ($1,$2,$3,'active')", [people.tenant, circle, people.member]);
  await f.admin.query(`insert into entitlements (tenant_id,id,user_id,resource_type,resource_id,source) values ($1,$2,$3,'community',$4,'admin_grant')`, [people.tenant, randomUUID(), people.member, circle]);
  const lunch = await event(people.owner, people.tenant, "Lunch");
  await setEventPlacement(f.db, people.owner, people.tenant, lunch, circle, true);
  await rsvpEvent(f.db, people.member, people.tenant, lunch, { state: "going", expectedVersion: 0 });
  await event(people.owner, people.tenant, "Quiet evening");
  await event(people.outsider, people.other, "Their event");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await f?.close(); });

it("writes a ministry's projects with their tasks, safe to open, and nothing of another ministry", async () => {
  const file = await exportProjects(f.db, people.admin, people.tenant);
  const [header, ...lines] = rows(file.body);
  expect(header).toBe("Project,Project status,Start date,End date,Task,Task status,Priority,Due,Assigned to,List");
  expect(lines).toHaveLength(2);
  // Projects come by name, and where "=" sorts depends on the database's collation: the two rows are read in a fixed order here.
  const [roof, bare] = [...lines].sort();
  expect(roof).toMatch(/^'=Roof,Draft,,,'=Roof task,Open,No priority,,exports-owner,'=Roof · Whole project$/);
  expect(bare).toBe("Empty one,Draft,,,,,,,,");
  expect(file.body).not.toContain("Private detail");
  expect(file.body).not.toContain("Theirs");
  expect(await audits("projects.export.created")).toEqual([{ tenant_id: people.tenant, actor_id: people.admin, metadata: { rows: "2" } }]);
  await expect(exportProjects(f.db, people.outsider, people.tenant)).rejects.toMatchObject({ status: 403 });
});

it("writes events with their answers for owners and admins only", async () => {
  const file = await exportEvents(f.db, people.admin, people.tenant);
  const [header, ...lines] = rows(file.body);
  expect(header).toBe("Event,Starts,Ends,Event status,Person,Response,Seat");
  expect(lines.filter((line) => line.startsWith("Lunch,"))).toEqual([expect.stringContaining(",Published,exports-member,Going,Active")]);
  expect(lines.filter((line) => line.startsWith("Quiet evening,"))).toEqual([expect.stringMatching(/,Published,,,$/)]);
  expect(lines).toHaveLength(2);
  expect(file.body).not.toContain("Their event");
  expect(await audits("events.export.created")).toHaveLength(1);
  for (const user of [people.member, people.viewer, people.outsider]) await expect(exportEvents(f.db, user, people.tenant)).rejects.toMatchObject({ status: 403 });
});

it("gives form answers only to those who manage forms", async () => {
  for (const user of [people.member, people.viewer, people.outsider]) await expect(exportFormAnswers(f.db, user, people.tenant)).rejects.toMatchObject({ status: 403 });
  expect(rows((await exportFormAnswers(f.db, people.owner, people.tenant)).body)).toEqual(["Form,Submitted,Person,Question,Answer"]);
});
