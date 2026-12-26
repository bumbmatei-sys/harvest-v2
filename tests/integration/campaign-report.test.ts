import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { recordGeneralGift } from "../../src/server/fundraising";
import { changeMemberAccess } from "../../src/server/access";
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { insertCampaign } from "../../src/server/campaigns";
import { changeCampaignReport, getCampaignReport } from "../../src/server/campaign-report";
import { changeCampaignLink } from "../../src/server/campaign-links";
import { createCampaignTask } from "../../src/server/campaign-boards";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// U07: a project report is drafted, reviewed and finished; its figures come from the project's records and money raised is for owners and admins.
const manager = "report-manager", owner = "report-owner", member = "report-member", viewer = "report-viewer", outsider = "report-outsider";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, project: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([manager, owner, member, viewer, outsider].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Report fixture", "ministry_nonprofit")).tenantId;
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1,$2,'member'), ($1,$3,'viewer'), ($1,$4,'member')", [tenant, member, viewer, manager]);
  project = (await withTenant(f.db, owner, tenant, "campaigns:write", (tx, id) => insertCampaign(tx, owner, id, { name: "Report project", type: "custom_project" }, "report-project"))).id;
  await createCampaignTask(f.db, owner, tenant, project, { title: "Done thing", board: "general", status: "done" });
  await createCampaignTask(f.db, owner, tenant, project, { title: "Open thing", board: "general", status: "todo" });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("goes from draft through review to a finished version that keeps its figures", async () => {
  expect(await getCampaignReport(f.db, owner, tenant, project)).toMatchObject({ open: null, finished: [], write: true, finish: true });
  await changeCampaignReport(f.db, member, tenant, project, { action: "start" });
  const started = await changeCampaignReport(f.db, member, tenant, project, { action: "start" });
  expect(started.open).toMatchObject({ version: 1, status: "draft", figures: { tasks: { done: 1, total: 2 } }, raised: null });
  expect(await getCampaignReport(f.db, viewer, tenant, project)).toMatchObject({ open: null, write: false });
  await expect(changeCampaignReport(f.db, viewer, tenant, project, { action: "start" })).rejects.toMatchObject({ status: 403 });
  await expect(changeCampaignReport(f.db, member, tenant, project, { action: "finish", revision: 1 })).rejects.toMatchObject({ status: 403 });
  await expect(changeCampaignReport(f.db, owner, tenant, project, { action: "finish", revision: 1 })).rejects.toMatchObject({ status: 409 });
  const sent = await changeCampaignReport(f.db, member, tenant, project, { action: "submit", revision: 1, summary: "What happened." });
  expect(sent.open).toMatchObject({ status: "review", summary: "What happened.", revision: 2 });
  await expect(changeCampaignReport(f.db, member, tenant, project, { action: "save", revision: 2, summary: "Changed" })).rejects.toMatchObject({ status: 409 });
  const done = await changeCampaignReport(f.db, owner, tenant, project, { action: "finish", revision: 2 });
  expect(done.open).toBeNull();
  expect(done.finished).toMatchObject([{ version: 1, status: "finished", summary: "What happened.", figures: { tasks: { done: 1, total: 2 } }, raised: [] }]);
  await createCampaignTask(f.db, owner, tenant, project, { title: "Later thing", board: "general", status: "todo" });
  const seen = await getCampaignReport(f.db, viewer, tenant, project);
  expect(seen.finished[0]).toMatchObject({ figures: { tasks: { total: 2 } }, raised: null });
  // The database itself refuses a change to a finished report, and money to anyone but owners and admins.
  const direct = await withTenant(f.db, owner, tenant, "campaigns:write", (tx) => tx.execute(sql`update campaign_reports set summary = 'x' where campaign_id = ${project} returning id`));
  expect(direct.rows).toEqual([]);
  const money = await withTenant(f.db, member, tenant, "campaigns:read", (tx) => tx.execute(sql`select * from campaign_report_money`));
  expect(money.rows).toEqual([]);
  // Reopening starts the next version in review and keeps the finished one.
  await expect(changeCampaignReport(f.db, member, tenant, project, { action: "revise" })).rejects.toMatchObject({ status: 403 });
  const again = await changeCampaignReport(f.db, owner, tenant, project, { action: "revise" });
  expect(again.open).toMatchObject({ version: 2, status: "review", summary: "What happened.", figures: { tasks: { total: 3 } } });
  expect(again.finished).toMatchObject([{ version: 1 }]);
  await expect(getCampaignReport(f.db, outsider, tenant, project)).rejects.toMatchObject({ status: 403 });
});

// Money is counted from all of the ministry's records, whoever finishes, one line per currency.
it("counts every currency for a finisher without Giving rights, and shows the amounts only to those who have them", async () => {
  const raising = (await withTenant(f.db, owner, tenant, "campaigns:write", (tx, id) => insertCampaign(tx, owner, id, { name: "Raising project", type: "custom_project" }, "raising-project"))).id;
  for (const [currency, amountCents] of [["EUR", "12300"], ["GBP", "500"]]) await recordGeneralGift(f.db, owner, tenant,
    { amountCents, currency, campaignId: raising, giftDate: new Date().toISOString().slice(0, 10), confirmed: true }, randomUUID());
  await changeMemberAccess(f.db, owner, tenant, { userId: manager, role: "collaborator", grants: { campaigns: "manage" } });
  await changeCampaignReport(f.db, owner, tenant, raising, { action: "start" });
  await changeCampaignReport(f.db, owner, tenant, raising, { action: "submit", revision: 1, summary: "Raised." });
  const done = await changeCampaignReport(f.db, manager, tenant, raising, { action: "finish", revision: 2 });
  expect(done.finished[0].raised).toBeNull();
  expect((await getCampaignReport(f.db, owner, tenant, raising)).finished[0].raised).toEqual([{ currency: "EUR", raisedCents: "12300" }, { currency: "GBP", raisedCents: "500" }]);
});

it("takes the project's own files as evidence, keeps them on the finished version and shows them only to file readers (U07-05)", async () => {
  const fileId = randomUUID(), other = randomUUID();
  for (const [id, name] of [[fileId, "Signed list.pdf"], [other, "Not linked.pdf"]]) await f.admin.query(
    "insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status) values ($1,$2,$3,$4,$5,'application/pdf',10,repeat('a',64),'ready')",
    [id, tenant, owner, `workspaces/${tenant}/files/${id}`, name]);
  const proof = (await withTenant(f.db, owner, tenant, "campaigns:write", (tx, id) => insertCampaign(tx, owner, id, { name: "Evidence project", type: "custom_project" }, "evidence-project"))).id;
  await changeCampaignLink(f.db, owner, tenant, proof, { kind: "file", targetId: fileId, linked: true });
  const started = await changeCampaignReport(f.db, owner, tenant, proof, { action: "start" });
  expect(started.files).toEqual([{ id: fileId, name: "Signed list.pdf" }]);
  await expect(changeCampaignReport(f.db, owner, tenant, proof, { action: "save", revision: 1, evidence: [other] })).rejects.toMatchObject({ status: 404 });
  const sent = await changeCampaignReport(f.db, owner, tenant, proof, { action: "submit", revision: 1, summary: "With proof.", evidence: [fileId] });
  expect(sent.open?.evidence).toEqual([{ id: fileId, name: "Signed list.pdf" }]);
  expect(sent.files).toEqual([]);
  const done = await changeCampaignReport(f.db, owner, tenant, proof, { action: "finish", revision: 2 });
  expect(done.finished[0].evidence).toEqual([{ id: fileId, name: "Signed list.pdf" }]);
  expect((await changeCampaignReport(f.db, owner, tenant, proof, { action: "revise" })).open?.evidence).toHaveLength(1);
  // Unlinked from the project, it is no longer named.
  await changeCampaignLink(f.db, owner, tenant, proof, { kind: "file", targetId: fileId, linked: false });
  expect((await getCampaignReport(f.db, owner, tenant, proof)).finished[0].evidence).toEqual([]);
});

it("counts reach, registrations, team joins and pledges apart, hides small groups and shows each only to who may see it (WF-08)", async () => {
  const wide = (await withTenant(f.db, owner, tenant, "campaigns:write", (tx, id) => insertCampaign(tx, owner, id, { name: "Counted project", type: "custom_project" }, "counted-project"))).id;
  const event = randomUUID(), team = randomUUID();
  await f.admin.query("insert into events (tenant_id, id, title, description, time_zone, starts_at, ends_at, status, created_by) values ($1,$2,'Evening','','UTC', now(), now() + interval '1 hour','draft',$3)", [tenant, event, owner]);
  await f.admin.query("insert into campaign_event_links (tenant_id, campaign_id, event_id, created_by) values ($1,$2,$3,$4)", [tenant, wide, event, owner]);
  for (let n = 0; n < 6; n++) {
    await f.admin.query("insert into users (id, name, email) values ($1,$1,$1 || '@example.invalid')", [`counted-${n}`]);
    await f.admin.query("insert into event_rsvps (tenant_id, event_id, user_id, state, sources) values ($1,$2,$3,'going','{\"public\":true}')", [tenant, event, `counted-${n}`]);
  }
  // Neither counts: a registration that no longer has a seat (they left the community that admitted them), and a cancelled event with its registrations.
  const cancelled = randomUUID();
  await f.admin.query("insert into users (id, name, email) values ('left-behind','left-behind','left-behind@example.invalid')");
  await f.admin.query("insert into event_rsvps (tenant_id, event_id, user_id, state, sources) values ($1,$2,'left-behind','going','{}')", [tenant, event]);
  await f.admin.query("insert into events (tenant_id, id, title, description, time_zone, starts_at, ends_at, status, created_by) values ($1,$2,'Off','','UTC', now(), now() + interval '1 hour','cancelled',$3)", [tenant, cancelled, owner]);
  await f.admin.query("insert into campaign_event_links (tenant_id, campaign_id, event_id, created_by) values ($1,$2,$3,$4)", [tenant, wide, cancelled, owner]);
  await f.admin.query("insert into event_rsvps (tenant_id, event_id, user_id, state, sources) values ($1,$2,'counted-0','going','{\"public\":true}')", [tenant, cancelled]);
  await f.admin.query("insert into volunteer_roles (tenant_id, id, name, campaign_id, department) values ($1,$2,'Hosts',$3,'volunteers')", [tenant, team, wide]);
  for (let n = 0; n < 2; n++) await f.admin.query("insert into volunteer_invitations (tenant_id, role_id, email, token_hash, status, expires_at, created_by) values ($1,$2,$3,repeat($4,64),'pending', now() + interval '7 days', $5)",
    [tenant, team, `invitee-${n}@example.invalid`, n === 0 ? "a" : "b", owner]);
  await changeCampaignReport(f.db, owner, tenant, wide, { action: "start" });
  await changeCampaignReport(f.db, owner, tenant, wide, { action: "submit", revision: 1, summary: "Counted." });
  const done = await changeCampaignReport(f.db, owner, tenant, wide, { action: "finish", revision: 2 });
  // Six registered and nobody checked in; two invitations are too few to show.
  expect(done.finished[0].figures).toMatchObject({ events: 1, registrations: 6, attendance: 0, invited: null, joined: null, scans: 0, responses: 0 });
  expect(done.finished[0].pledged).toEqual([]);
  expect((await getCampaignReport(f.db, viewer, tenant, wide)).finished[0].figures).toMatchObject({ registrations: null, attendance: null, invited: null, scans: null, responses: null });
});
