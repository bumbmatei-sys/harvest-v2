import "server-only";

import { z } from "zod";
import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { uuidInput } from "../../lib/contact-input";
import { CRM_PAGE_SIZE } from "../../lib/crm-input";
import { parseTaskQuery } from "../../lib/crm-tasks";
import { getCompany, searchCompaniesByName } from "../companies";
import { getContact, searchContactsByName } from "../contacts";
import { listTasks } from "../crm-tasks";
import { AccessError, can } from "../permissions";
import { withTenant } from "../tenancy";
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

/**
 * The model-facing registry. Discovery, validation and dispatch all resolve to this profile, never to the
 * legacy CRM-08 projections in crm-tools.ts, which return contact identifiers for their existing callers.
 */
export const modelSafeCrmDescriptions: Record<Tool, string> = {
  crm_search_people: "Search People in this ministry by display name. Returns record references, permitted display names and the primary Organization reference, 20 per page.",
  crm_get_person: "Read one person's record reference, permitted display name and primary Organization reference.",
  crm_search_organizations: "Search Organizations in this ministry by display name. Returns record references and permitted display names, 20 per page.",
  crm_get_organization: "Read one Organization's record reference and permitted display name.",
  crm_list_my_tasks: "List the caller's own tasks as record references with status, priority and due time. Titles and bodies are not included.",
};

/** Tool definitions for a model, limited to what this caller's role may read in this ministry. */
export async function describeModelSafeCrmTools(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "workspace:read", async (_tx, _tenant, _role, access) =>
    (Object.keys(modelSafeCrmInputs) as Tool[]).filter((name) => can(access, crmTools[name].permission)).map((name) => ({
      name, description: modelSafeCrmDescriptions[name], mode: "read" as const, requiresApproval: false,
      inputSchema: z.toJSONSchema(modelSafeCrmInputs[name], { io: "input" }),
    })));
}

/** Searches read at most this many name matches before applying the display policy, then page in memory. */
export const MODEL_SAFE_SEARCH_CAP = 500;
function pageOf<T>(rows: T[], page: number) {
  return { total: rows.length, page, items: rows.slice((page - 1) * CRM_PAGE_SIZE, page * CRM_PAGE_SIZE) };
}
function tooBroad(truncated: boolean) {
  if (truncated) throw new AccessError(400, message("Errors.assistantSearchTooBroad"));
}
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
      // Hidden names are removed before counting and paging, so they cannot affect any model-visible result.
      const result = await searchContactsByName(db, userId, workspaceId, input.query, MODEL_SAFE_SEARCH_CAP);
      tooBroad(result.truncated);
      const { total, page, items } = pageOf(result.rows.filter((row) => displayName(row.name) !== null), input.page);
      return { total, page, people: items.map(person) };
    }
    case "crm_get_person": {
      const input = parseArgs(modelSafeCrmInputs.crm_get_person, raw);
      return person(await getContact(db, userId, workspaceId, input.personId));
    }
    case "crm_search_organizations": {
      const input = parseArgs(modelSafeCrmInputs.crm_search_organizations, raw);
      const result = await searchCompaniesByName(db, userId, workspaceId, input.query, MODEL_SAFE_SEARCH_CAP);
      tooBroad(result.truncated);
      const { total, page, items } = pageOf(result.rows.filter((row) => displayName(row.name) !== null), input.page);
      return { total, page, organizations: items.map(organization) };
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
