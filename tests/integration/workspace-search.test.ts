import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember, updateWorkspacePeopleFeatures } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createContact } from "../../src/server/contacts";
import { createDeal, listPipelines } from "../../src/server/crm-deals";
import { createCrmForm } from "../../src/server/crm-forms";
import { saveEvent, searchEvents, transitionEvent } from "../../src/server/events";
import { searchWorkspaceRecords } from "../../src/server/phone-search";

// Global search: projects, events, deals and forms join people and docs, each only for someone who may open it.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const ids = ["ws-owner", "ws-viewer", "ws-outsider"];
const found = async (user: string, where = tenant) => (await searchWorkspaceRecords(f.db, user, where, "Summer")).map((hit) => hit.kind).sort();
beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(ids.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "ws-owner", "Grace Fellowship", "ministry_nonprofit")).tenantId;
  other = (await createWorkspace(f.db, "ws-outsider", "Hope Chapel", "church")).tenantId;
  await putMember(f.db, "ws-owner", tenant, "ws-viewer@example.invalid", "viewer");
}, 120000);
afterAll(async () => { await f?.close(); });

it("finds a project, an event, a deal and a form by name, and keeps the form from a viewer and everything from another ministry", async () => {
  await createCampaign(f.db, "ws-owner", tenant, { name: "Summer mission", type: "custom_project" }, crypto.randomUUID());
  await updateWorkspacePeopleFeatures(f.db, "ws-owner", tenant, { pipelines: true });
  const [pipeline] = await listPipelines(f.db, "ws-owner", tenant);
  const person = await createContact(f.db, "ws-owner", tenant, { name: "Daniel Grant" }) as { id: string };
  await createDeal(f.db, "ws-owner", tenant, { name: "Summer partner", pipelineId: pipeline.id, stageId: pipeline.stages[0].id, contactId: person.id });
  const form = await createCrmForm(f.db, "ws-owner", tenant, { template: "visitor" });
  await f.admin.query("update form_versions set definition = jsonb_set(definition, '{title}', '\"Summer sign-up\"') where form_id = $1", [form.id]);
  const event = crypto.randomUUID(), day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
  await saveEvent(f.db, "ws-owner", tenant, event, { version: 0, title: "Summer picnic", timeZone: "Europe/Bucharest", startsAt: at(20), endsAt: at(20.1) });
  expect(await found("ws-owner")).toEqual(["deal", "event", "form", "project"]);
  // A draft event and a form are for those who manage them.
  expect(await found("ws-viewer")).toEqual(["deal", "project"]);
  await transitionEvent(f.db, "ws-owner", tenant, event, { action: "publish", version: 1 });
  // Published with no community, it still is not the viewer's to open.
  expect(await found("ws-viewer")).toEqual(["deal", "project"]);
  await expect(found("ws-outsider")).rejects.toMatchObject({ status: expect.any(Number) });
  expect(await found("ws-outsider", other)).toEqual([]);
  // Deals follow the Pipelines switch, as their menus do.
  await updateWorkspacePeopleFeatures(f.db, "ws-owner", tenant, { pipelines: false });
  expect(await found("ws-owner")).toEqual(["event", "form", "project"]);
});

it("finds events of any date for those who may open them, and nothing for anyone else", async () => {
  const day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day).toISOString();
  for (const [title, days] of [["Harvest supper long ago", -500], ["Harvest supper far ahead", 500]] as const)
    await saveEvent(f.db, "ws-owner", tenant, crypto.randomUUID(), { version: 0, title, timeZone: "Europe/Bucharest", startsAt: at(days), endsAt: at(days + 0.1) });
  // Upcoming first, then past.
  expect((await searchEvents(f.db, "ws-owner", tenant, "harvest supper")).map((event) => event.title)).toEqual(["Harvest supper far ahead", "Harvest supper long ago"]);
  expect(await searchEvents(f.db, "ws-viewer", tenant, "harvest supper")).toEqual([]);
  expect(await searchEvents(f.db, "ws-outsider", tenant, "harvest supper")).toEqual([]);
  expect(await searchEvents(f.db, "ws-outsider", other, "harvest supper")).toEqual([]);
});
