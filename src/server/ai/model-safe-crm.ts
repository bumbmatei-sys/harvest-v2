import "server-only";

import type { z } from "zod";
import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { parseTaskQuery } from "../../lib/crm-tasks";
import { getCompany, listCompanies } from "../companies";
import { getContact, listContacts } from "../contacts";
import { listTasks } from "../crm-tasks";
import { AccessError } from "../permissions";
import { crmTools } from "./crm-tools";

/** Input allow-list for the model-facing profile. CRM-08 keeps its existing contract. */
export const modelSafeCrmInputs = {
  crm_search_people: crmTools.crm_search_people.input,
  crm_get_person: crmTools.crm_get_person.input,
  crm_search_organizations: crmTools.crm_search_organizations.input,
  crm_get_organization: crmTools.crm_get_organization.input,
  crm_list_my_tasks: crmTools.crm_list_my_tasks.input,
} as const;

type Tool = keyof typeof modelSafeCrmInputs;
type Scope = { db: Database; userId: string; workspaceId: string };

function recordRef<Kind extends "person" | "organization" | "task">(kind: Kind, id: string) {
  return { kind, id };
}

function displayName(name: string) {
  // Display names are untrusted. Suppress address, handle, phone and markup-shaped labels.
  return /^[\p{L}\p{M}\p{N} .'’&(),-]{1,160}$/u.test(name) && name.replace(/[^\p{Nd}]/gu, "").length < 7
    ? name
    : null;
}

function person(row: { id: string; name: string; companies: { companyId: string; isPrimary: boolean }[] }) {
  const primary = row.companies.find((company) => company.isPrimary);
  return {
    record: recordRef("person", row.id),
    displayName: displayName(row.name),
    primaryOrganization: primary ? recordRef("organization", primary.companyId) : null,
  };
}

function organization(row: { id: string; name: string }) {
  return { record: recordRef("organization", row.id), displayName: displayName(row.name) };
}

function parseArgs<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const result = schema.safeParse(raw);
  if (!result.success) throw new AccessError(400, message("Errors.assistantToolUnavailable"));
  return result.data;
}

/** Pass the verified actor and active ministry from trusted server code. Each domain read reauthorizes them. */
export async function readModelSafeCrm({ db, userId, workspaceId }: Scope, name: string, raw: unknown) {
  if (!Object.hasOwn(modelSafeCrmInputs, name)) {
    throw new AccessError(404, message("Errors.assistantToolUnavailable"));
  }

  switch (name as Tool) {
    case "crm_search_people": {
      const input = parseArgs(modelSafeCrmInputs.crm_search_people, raw);
      const result = await listContacts(db, userId, workspaceId, { q: input.query, page: input.page }, { searchByNameOnly: true });
      return { total: result.total, page: result.page, people: result.rows.map(person) };
    }
    case "crm_get_person": {
      const input = parseArgs(modelSafeCrmInputs.crm_get_person, raw);
      return person(await getContact(db, userId, workspaceId, input.personId));
    }
    case "crm_search_organizations": {
      const input = parseArgs(modelSafeCrmInputs.crm_search_organizations, raw);
      const result = await listCompanies(db, userId, workspaceId, { q: input.query, page: input.page }, { searchByNameOnly: true });
      return { total: result.total, page: result.page, organizations: result.rows.map(organization) };
    }
    case "crm_get_organization": {
      const input = parseArgs(modelSafeCrmInputs.crm_get_organization, raw);
      return organization(await getCompany(db, userId, workspaceId, input.organizationId));
    }
    case "crm_list_my_tasks": {
      const input = parseArgs(modelSafeCrmInputs.crm_list_my_tasks, raw);
      const parsed = parseTaskQuery({ assignee: "me", status: input.status, page: String(input.page) });
      if (!parsed.success) throw new AccessError(400, message("Errors.assistantToolUnavailable"));
      const result = await listTasks(db, userId, workspaceId, parsed.data);
      return {
        total: result.total,
        page: result.page,
        tasks: result.tasks.map((task) => ({
          record: recordRef("task", task.id),
          status: task.status,
          priority: task.priority,
          dueAt: task.dueAt ? new Date(task.dueAt).toISOString() : null,
        })),
      };
    }
  }
}
