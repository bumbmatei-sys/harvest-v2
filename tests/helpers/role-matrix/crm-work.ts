import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  contacts, crmAssociations, crmFormPublications, crmFormResponses, crmImportRows, crmImports, crmNotes, crmNotificationPreferences,
  crmNotifications, crmPipelines, crmPipelineStages, crmSavedViews, crmTasks, crmTaskSubtasks, crmWebhookEndpoints, forms,
  formVersions, opportunities, taskProjects,
} from "@/db/schema";
import { createCompany } from "@/server/companies";
import { createContact } from "@/server/contacts";
import { createDeal, createPipeline, createStage, listPipelines } from "@/server/crm-deals";
import { createCrmForm, getCrmForm } from "@/server/crm-forms";
import { commitImport, createImport, previewImport } from "@/server/crm-imports";
import { createNote, createTask, updateTask } from "@/server/crm-tasks";
import { createView } from "@/server/crm-views";
import { createWebhookEndpoint } from "@/server/crm-webhooks";
import { createTaskProject } from "@/server/task-projects";
import { areaCases, permit, type MatrixFixture } from "./cases";

const local = "Synthetic matrix CRM work";
const foreign = "Synthetic other ministry CRM work";
const viewState = { q: "", filters: [] };
const dealTables = [opportunities, crmPipelines, crmPipelineStages] as const;
const taskTables = [crmTasks, crmTaskSubtasks, taskProjects] as const;
const formTables = [forms, formVersions, crmFormPublications, crmFormResponses] as const;
const importTables = [crmImports, crmImportRows, contacts] as const;

async function records(fixture: MatrixFixture, tenant: string, user: string, marker: string) {
  const { db } = fixture;
  const company = await createCompany(db, user, tenant, { name: marker });
  const contact = await createContact(db, user, tenant, { name: marker });
  const deal = await createDeal(db, user, tenant, { name: marker, companyId: company.id });
  const pipeline = await createPipeline(db, user, tenant, { name: marker.slice(0, 40) });
  const project = await createTaskProject(db, user, tenant, { name: marker.slice(0, 40) });
  const task = await createTask(db, user, tenant, { title: marker, projectId: project.id });
  const note = await createNote(db, user, tenant, { target: "person", targetId: contact.id, body: marker });
  const form = await createCrmForm(db, user, tenant, { template: "visitor", destination: { type: "people" } });
  const crmImport = await createImport(db, user, tenant, { entity: "person", clientKey: randomUUID(), fileName: "synthetic.csv",
    csv: `Name,Email\n${marker},matrix-${randomUUID()}@example.invalid` });
  const view = await createView(db, user, tenant, { objectType: "person", name: marker.slice(0, 40), shared: true, state: viewState });
  const { endpoint } = await createWebhookEndpoint(db, user, tenant, { url: "https://hooks.example.org/matrix", eventTypes: ["crm.person.created"] }, randomUUID());
  return { company, contact, deal, pipeline, project, task, note, form, crmImport, view, endpoint };
}

export async function seedCrmWork(fixture: MatrixFixture) {
  const { people } = fixture;
  return {
    own: await records(fixture, people.tenant, people.owner, local),
    other: await records(fixture, people.other, people.outsider, foreign),
  };
}

type Records = Awaited<ReturnType<typeof seedCrmWork>>;
type Own = Records["own"];
const excluded = (other: Own) => [foreign, other.deal.id, other.task.id, other.form.id, other.crmImport.id, other.endpoint.id, other.pipeline.id];
const own = (_: MatrixFixture, { own, other }: Records) => ({
  params: {
    dealId: own.deal.id, taskId: own.task.id, noteId: own.note.id, projectId: own.project.id, formId: own.form.id, importId: own.crmImport.id,
    pipelineId: own.pipeline.id, viewId: own.view.id, endpointId: own.endpoint.id,
  },
  excluded: excluded(other),
});
const query = (values: Record<string, string>) => (fixture: MatrixFixture, records: Records) => ({ ...own(fixture, records), query: new URLSearchParams(values) });
const showsLocal = (text: string) => expect(text).toContain(local);
const foreignId = (key: keyof Own, param: string) => ({ other }: Records) => ({
  foreign: { [param]: (other[key] as { id: string }).id }, missing: { [param]: randomUUID() },
});

/** A fresh record for each caller, so a permitted write never changes what the next caller sees. */
function fresh<T>(make: (fixture: MatrixFixture) => Promise<T>, operation: (created: T, records: Records) => { params: Record<string, string>; body?: unknown; query?: URLSearchParams }) {
  return async (fixture: MatrixFixture, records: Records) => {
    const created = await make(fixture);
    const next = operation(created, records);
    return { ...own(fixture, records), ...next, params: { ...own(fixture, records).params, ...next.params } };
  };
}
const as = ({ db, people }: MatrixFixture) => ({ db, user: people.owner, tenant: people.tenant });
const newDeal = async (fixture: MatrixFixture) => {
  const { db, user, tenant } = as(fixture);
  const company = await createCompany(db, user, tenant, { name: local });
  return createDeal(db, user, tenant, { name: local, companyId: company.id });
};
const newTask = (fixture: MatrixFixture) => { const { db, user, tenant } = as(fixture); return createTask(db, user, tenant, { title: local }); };
const newPipeline = (fixture: MatrixFixture) => { const { db, user, tenant } = as(fixture); return createPipeline(db, user, tenant, { name: `Matrix ${randomUUID().slice(0, 8)}` }); };
const newForm = (fixture: MatrixFixture) => { const { db, user, tenant } = as(fixture); return createCrmForm(db, user, tenant, { template: "visitor", destination: { type: "people" } }); };
const newImport = async (fixture: MatrixFixture, preview = false) => {
  const { db, user, tenant } = as(fixture);
  const created = await createImport(db, user, tenant, { entity: "person", clientKey: randomUUID(), fileName: "synthetic.csv",
    csv: `Name,Email\n${local},matrix-${randomUUID()}@example.invalid` });
  if (preview) await previewImport(db, user, tenant, created.id, { version: created.version });
  return created;
};

/** A ministry keeps at most ten endpoints, so clear earlier callers' endpoints before adding one. */
const newEndpoint = async (fixture: MatrixFixture) => {
  const { db, user, tenant } = as(fixture);
  await fixture.admin.query("DELETE FROM crm_webhook_endpoints WHERE tenant_id = $1 AND url <> 'https://hooks.example.org/matrix'", [tenant]);
  return (await createWebhookEndpoint(db, user, tenant, { url: "https://hooks.example.org/matrix-fresh", eventTypes: ["crm.person.created"] }, randomUUID())).endpoint;
};
const deals = permit("opportunities:read", 403), dealWrite = permit("opportunities:write", 403);
const pipelines = permit("crm:pipelines_write", 403);
const tasks = permit("tasks:read", 403), taskWrite = permit("tasks:write", 403);
const notes = permit("notes:write", 403);
const formsManage = permit("crm:forms_manage", 403);
const imports = permit("crm:import", 403);
const webhooks = permit("webhooks:manage", 403);

export const crmWorkCases = areaCases<Records>("/crm", [
  // Deals and pipelines.
  { path: "/deals", method: "GET", ...deals, prepare: own, verify: showsLocal },
  { path: "/deals", method: "POST", ...dealWrite, status: 201, tables: dealTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { name: local, companyId: records.own.company.id } }) },
  { path: "/deals/[dealId]", method: "GET", ...deals, prepare: own, foreign: foreignId("deal", "dealId"), verify: showsLocal },
  { path: "/deals/[dealId]", method: "PATCH", ...dealWrite, tables: dealTables,
    prepare: fresh(newDeal, (deal) => ({ params: { dealId: deal.id }, body: { name: "Synthetic amended deal", version: deal.version } })) },
  { path: "/deals/[dealId]/move", method: "POST", ...dealWrite, tables: dealTables,
    prepare: fresh(async (fixture) => {
      const deal = await newDeal(fixture);
      const { db, user, tenant } = as(fixture);
      const pipeline = (await listPipelines(db, user, tenant)).find((item) => item.isDefault)!;
      return { deal, stageId: pipeline.stages[1].id };
    }, ({ deal, stageId }) => ({ params: { dealId: deal.id }, body: { stageId, version: deal.version } })) },
  { path: "/deals/[dealId]/timeline", method: "GET", ...deals, prepare: own, foreign: foreignId("deal", "dealId") },
  { path: "/pipelines", method: "GET", ...deals, prepare: own, verify: showsLocal },
  { path: "/pipelines", method: "POST", ...pipelines, status: 201, tables: dealTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { name: `Matrix ${randomUUID().slice(0, 8)}` } }) },
  { path: "/pipelines/[pipelineId]", method: "PATCH", ...pipelines, tables: dealTables,
    prepare: fresh(newPipeline, (pipeline) => ({ params: { pipelineId: pipeline.id }, body: { name: "Synthetic amended pipeline", version: pipeline.version } })) },
  { path: "/pipelines/[pipelineId]/stages", method: "POST", ...pipelines, status: 201, tables: dealTables,
    prepare: fresh(newPipeline, (pipeline) => ({ params: { pipelineId: pipeline.id }, body: { name: "Synthetic stage" } })) },
  { path: "/pipelines/[pipelineId]/stages", method: "PUT", ...pipelines, tables: dealTables,
    prepare: fresh(async (fixture) => {
      const pipeline = await newPipeline(fixture);
      const { db, user, tenant } = as(fixture);
      const found = (await listPipelines(db, user, tenant)).find((item: { id: string }) => item.id === pipeline.id)!;
      return { pipeline, stageIds: found.stages.map((stage: { id: string }) => stage.id).reverse() };
    }, ({ pipeline, stageIds }) => ({ params: { pipelineId: pipeline.id }, body: { stageIds } })) },
  { path: "/stages/[stageId]", method: "PATCH", ...pipelines, tables: dealTables,
    prepare: fresh(async (fixture) => {
      const pipeline = await newPipeline(fixture);
      const { db, user, tenant } = as(fixture);
      return createStage(db, user, tenant, pipeline.id, { name: "Synthetic stage" });
    }, (stage) => ({ params: { stageId: stage.id }, body: { name: "Synthetic amended stage", version: stage.version } })) },
  // Tasks, projects, notes and notices.
  { path: "/tasks", method: "GET", ...tasks, prepare: query({ assignee: "any", status: "all" }), verify: showsLocal },
  { path: "/tasks", method: "POST", ...taskWrite, status: 201, tables: taskTables, prepare: (fixture, records) => ({ ...own(fixture, records), body: { title: local } }) },
  { path: "/tasks/[taskId]", method: "GET", ...tasks, prepare: own, foreign: foreignId("task", "taskId"), verify: showsLocal },
  { path: "/tasks/[taskId]", method: "PATCH", ...taskWrite, tables: taskTables,
    prepare: fresh(newTask, (task) => ({ params: { taskId: task.id }, body: { title: "Synthetic amended task", version: task.version } })) },
  { path: "/tasks/[taskId]/move", method: "POST", ...taskWrite, tables: taskTables,
    prepare: fresh(newTask, (task) => ({ params: { taskId: task.id }, body: { status: "in_progress", version: task.version } })) },
  { path: "/tasks/[taskId]/undo-completion", method: "POST", ...taskWrite, tables: taskTables,
    prepare: fresh(async (fixture) => {
      const task = await newTask(fixture);
      const { db, user, tenant } = as(fixture);
      return updateTask(db, user, tenant, task.id, { status: "done", version: task.version });
    }, (task) => ({ params: { taskId: task.id }, body: { status: "open", version: task.version } })) },
  { path: "/tasks/board", method: "GET", ...tasks, prepare: own },
  { path: "/tasks/calendar", method: "GET", ...tasks, prepare: query({ from: "2026-03-01", to: "2026-03-31", scope: "all" }) },
  { path: "/task-projects", method: "GET", ...tasks, prepare: own, verify: showsLocal },
  { path: "/task-projects", method: "POST", ...taskWrite, status: 201, tables: taskTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { name: `Matrix ${randomUUID().slice(0, 8)}` } }) },
  { path: "/task-projects/[projectId]", method: "PATCH", ...taskWrite, tables: taskTables,
    prepare: fresh((fixture) => { const { db, user, tenant } = as(fixture); return createTaskProject(db, user, tenant, { name: `Matrix ${randomUUID().slice(0, 8)}` }); },
      (project) => ({ params: { projectId: project.id }, body: { name: `Matrix ${randomUUID().slice(0, 8)}`, version: project.version } })) },
  { path: "/notes", method: "POST", ...notes, status: 201, tables: [crmNotes],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { target: "person", targetId: records.own.contact.id, body: local } }) },
  // Only the author, an owner or an admin can change a note; the fixture note belongs to the owner.
  { path: "/notes/[noteId]", method: "PATCH", ...notes, staff: ["owner", "admin"], tables: [crmNotes],
    prepare: fresh(async (fixture) => {
      const { db, user, tenant } = as(fixture);
      const contact = await createContact(db, user, tenant, { name: local });
      return createNote(db, user, tenant, { target: "person", targetId: contact.id, body: local });
    }, (note) => ({ params: { noteId: note.id }, body: { body: "Synthetic amended note", version: note.version } })) },
  { path: "/notifications", method: "GET", ...tasks, prepare: own },
  { path: "/notifications", method: "POST", ...tasks, tables: [crmNotifications], prepare: (fixture, records) => ({ ...own(fixture, records), body: { ids: "all" } }) },
  { path: "/notifications/unread-count", method: "GET", ...tasks, prepare: own },
  { path: "/notifications/preferences", method: "PUT", ...tasks, tables: [crmNotificationPreferences],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { due: false } }) },
  // Saved views.
  { path: "/views", method: "GET", ...permit("contacts:read", 403), prepare: query({ object: "person" }), verify: showsLocal },
  { path: "/views", method: "POST", ...permit("contacts:write", 403), status: 201, tables: [crmSavedViews],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { objectType: "person", name: `Matrix ${randomUUID().slice(0, 8)}`, shared: false, state: viewState } }) },
  { path: "/views/[viewId]", method: "PATCH", ...permit("contacts:write", 403), tables: [crmSavedViews],
    prepare: fresh((fixture) => { const { db, user, tenant } = as(fixture); return createView(db, user, tenant, { objectType: "person", name: `Matrix ${randomUUID().slice(0, 8)}`, shared: true, state: viewState }); },
      (view) => ({ params: { viewId: view.id }, query: new URLSearchParams({ object: "person" }), body: { name: "Synthetic amended view", version: view.version } })) },
  { path: "/views/[viewId]", method: "DELETE", ...permit("contacts:write", 403), tables: [crmSavedViews],
    prepare: fresh((fixture) => { const { db, user, tenant } = as(fixture); return createView(db, user, tenant, { objectType: "person", name: `Matrix ${randomUUID().slice(0, 8)}`, shared: true, state: viewState }); },
      (view) => ({ params: { viewId: view.id }, query: new URLSearchParams({ object: "person" }) })) },
  // Forms.
  { path: "/forms", method: "GET", ...formsManage, prepare: own },
  { path: "/forms", method: "POST", ...formsManage, status: 201, tables: formTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { template: "visitor", destination: { type: "people" } } }) },
  { path: "/forms/[formId]", method: "GET", ...formsManage, prepare: own, foreign: foreignId("form", "formId") },
  { path: "/forms/[formId]", method: "PUT", ...formsManage, tables: formTables,
    prepare: fresh(async (fixture) => {
      const form = await newForm(fixture);
      const { db, user, tenant } = as(fixture);
      return { form, draft: await getCrmForm(db, user, tenant, form.id) };
    }, ({ form, draft }) => ({ params: { formId: form.id }, body: { definition: draft.definition, revision: draft.definition.revision } })) },
  { path: "/forms/[formId]/duplicate", method: "POST", ...formsManage, status: 201, tables: formTables, prepare: own },
  { path: "/forms/[formId]/publication", method: "POST", ...formsManage, tables: formTables,
    prepare: fresh(async (fixture) => {
      const form = await newForm(fixture);
      const { db, user, tenant } = as(fixture);
      return { form, draft: await getCrmForm(db, user, tenant, form.id) };
    }, ({ form, draft }) => ({ params: { formId: form.id }, body: { action: "publish", slug: `matrix-${randomUUID().slice(0, 8)}`, revision: draft.definition.revision } })) },
  { path: "/forms/[formId]/responses", method: "GET", ...formsManage, prepare: own, foreign: foreignId("form", "formId") },
  { path: "/forms/responses/purge", method: "POST", ...formsManage, tables: formTables, prepare: own },
  // Imports.
  { path: "/imports", method: "GET", ...imports, prepare: own },
  { path: "/imports", method: "POST", ...imports, status: 201, tables: importTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { entity: "person", clientKey: randomUUID(), fileName: "synthetic.csv", csv: `Name\n${local}` } }) },
  { path: "/imports/[importId]", method: "GET", ...imports, prepare: own, foreign: foreignId("crmImport", "importId") },
  { path: "/imports/[importId]", method: "PATCH", ...imports, tables: importTables,
    prepare: fresh((fixture) => newImport(fixture), (created) => ({ params: { importId: created.id }, body: { version: created.version, onMatch: "fill" } })) },
  { path: "/imports/[importId]/preview", method: "POST", ...imports, tables: importTables,
    prepare: fresh((fixture) => newImport(fixture), (created) => ({ params: { importId: created.id }, body: { version: created.version } })) },
  { path: "/imports/[importId]/commit", method: "POST", ...imports, tables: importTables,
    prepare: fresh((fixture) => newImport(fixture, true), (created) => ({ params: { importId: created.id } })) },
  // The rollback definer also requires the import's creator or an owner or admin, so a member cannot undo another person's import.
  { path: "/imports/[importId]/rollback", method: "POST", ...imports, staff: ["owner", "admin"], tables: importTables,
    prepare: fresh(async (fixture) => {
      const created = await newImport(fixture, true);
      const { db, user, tenant } = as(fixture);
      await commitImport(db, user, tenant, created.id);
      return created;
    }, (created) => ({ params: { importId: created.id } })) },
  { path: "/imports/[importId]/report", method: "GET", ...imports, prepare: own, foreign: foreignId("crmImport", "importId") },
  // Exports, reports and diagnostics.
  { path: "/export", method: "GET", ...permit("crm:export", 403), prepare: query({ entity: "person" }), verify: showsLocal },
  { path: "/export/count", method: "GET", ...permit("crm:export", 403), prepare: query({ entity: "person" }) },
  { path: "/reports", method: "GET", ...permit("crm:reports", 403), prepare: own },
  { path: "/reports/export", method: "GET", ...permit("crm:reports_export", 403), prepare: query({ table: "deals" }) },
  { path: "/diagnostics", method: "GET", ...permit("crm:read_diagnostics", 403), prepare: own },
  { path: "/inactive-contacts", method: "GET", ...permit("contacts:erase", 404), prepare: own },
  { path: "/sources/options", method: "GET", ...permit("contacts:sources_read", 403), prepare: own },
  { path: "/associations", method: "POST", ...permit("contacts:write", 403), tables: [crmAssociations],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { source: "form", kind: "form_submission", purpose: "newsletter", contactId: records.own.contact.id } }) },
  // Outbound webhooks.
  { path: "/webhooks", method: "GET", ...webhooks, prepare: own },
  { path: "/webhooks", method: "POST", ...webhooks, status: 201, tables: [crmWebhookEndpoints],
    prepare: async (fixture, records) => {
      await fixture.admin.query("DELETE FROM crm_webhook_endpoints WHERE tenant_id = $1 AND url <> 'https://hooks.example.org/matrix'", [fixture.people.tenant]);
      return { ...own(fixture, records), body: { url: "https://hooks.example.org/matrix-new", eventTypes: ["crm.person.created"] } };
    } },
  { path: "/webhooks/[endpointId]", method: "PATCH", ...webhooks, tables: [crmWebhookEndpoints],
    prepare: fresh(newEndpoint, (endpoint) => ({ params: { endpointId: endpoint.id }, body: { version: endpoint.version, status: "disabled" } })) },
  { path: "/webhooks/[endpointId]", method: "DELETE", ...webhooks, tables: [crmWebhookEndpoints],
    prepare: fresh(newEndpoint, (endpoint) => ({ params: { endpointId: endpoint.id } })) },
  { path: "/webhooks/[endpointId]/deliveries", method: "GET", ...webhooks, prepare: own, foreign: foreignId("endpoint", "endpointId") },
]);
