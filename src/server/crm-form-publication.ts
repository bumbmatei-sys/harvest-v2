import { sql } from "drizzle-orm";
import { checkCapacity } from "./plans";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { FORM_KIND, formIssues, type FormBlock } from "../lib/crm-forms";
import { answerText, questions, type FormAnswers } from "../lib/crm-form-answers";
import { CSV_BOM, csvLine } from "../lib/csv";
import { syntheticCrmFormsKey } from "./crm-form-mode";
import { checkDestination, checkFormMedia, checkNewsletterDefinition, loadCrmForm, lockCrmForm } from "./crm-forms";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

const publicationInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), slug: z.string().max(64), revision: z.number().int().min(1).max(2_147_483_647) }).strict(),
  z.object({ action: z.literal("retire") }).strict(),
]);

/** Publishes (or retires) a form inside a transaction that already runs as someone who may manage forms: the forms screen and publishing a page with a new form on it. */
export async function transitionFormIn(tx: Transaction, tenantId: string, id: string, input: z.infer<typeof publicationInput>) {
  if (!syntheticCrmFormsKey()) throw new AccessError(404, message("CrmForms.errors.notFound"));
  await lockCrmForm(tx, tenantId, id);
  let slug: string | null = null;
  let revision: number | null = null;
  if (input.action === "publish") {
    ({ slug, revision } = input);
    const { form, draftId } = await loadCrmForm(tx, tenantId, id);
    if (form.definition.revision !== revision) throw new AccessError(409, message("CrmForms.errors.stale"), { reason: "stale" });
    // A form that is not live becomes live here: that is the capacity event for active forms. A new revision of a live form adds nothing.
    if (form.publication?.state !== "published") await checkCapacity(tx, tenantId, "activeForms", 1);
    const definition = form.definition;
    if (formIssues(definition).length || definition.blocks.some(block => block.required && block.type === "upload")
      || (definition.destination?.type === "organizations" && !definition.blocks.some(block => block.mapTo === "organization"))) {
      throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: "invalid_definition" });
    }
    await checkDestination(tx, tenantId, definition.destination);
    await checkFormMedia(tx, tenantId, definition);
    if (definition.newsletter) {
      // The texts are frozen with the publication, so make them current for the ministry's name right now, in place (the revision does not change).
      const stamped = await checkNewsletterDefinition(tx, tenantId, definition);
      if (JSON.stringify(stamped) !== JSON.stringify(definition)) {
        await tx.execute(sql`update form_versions set definition = ${JSON.stringify(stamped)}::jsonb where tenant_id = ${tenantId} and id = ${draftId}::uuid and status = 'draft'`);
      }
    }
  }
  const { rows: [result] } = await tx.execute<{ outcome: string }>(
    sql`select public.crm_form_transition(${tenantId}, ${id}, ${input.action}, ${slug}, ${revision}) as outcome`);
  if (result.outcome === "not_found") throw new AccessError(404, message("CrmForms.errors.notFound"));
  if (["stale", "slug_taken", "immutable_slug"].includes(result.outcome)) {
    throw new AccessError(409, message("Errors.checkTheSuppliedDetails"), { reason: result.outcome });
  }
  if (result.outcome !== "ok" && result.outcome !== "unchanged") {
    throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: result.outcome });
  }
  return (await loadCrmForm(tx, tenantId, id)).form.publication;
}

export function transitionCrmForm(db: Database, userId: string, workspace: string, formId: string, raw: unknown) {
  const input = publicationInput.parse(raw);
  const id = uuidInput.parse(formId);
  return withTenant(db, userId, uuidInput.parse(workspace), "crm:forms_manage", (tx, tenantId) => transitionFormIn(tx, tenantId, id, input));
}

const cursorInput = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z\|[a-f0-9-]{36}$/);
const pageInput = z.object({ cursor: cursorInput.optional(), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict();
export function listCrmFormResponses(db: Database, userId: string, workspace: string, formId: string, raw: unknown) {
  const input = pageInput.parse(raw);
  const [before, beforeId] = input.cursor?.split("|") ?? [];
  if (before && !Number.isFinite(Date.parse(before))) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  if (beforeId) uuidInput.parse(beforeId);
  return withTenant(db, userId, uuidInput.parse(workspace), "crm:forms_manage", async (tx, tenantId) => {
    const { form } = await loadCrmForm(tx, tenantId, uuidInput.parse(formId));
    // Keep microsecond precision in the cursor, even though JavaScript Dates round to milliseconds.
    const { rows } = await tx.execute<{ id: string; submittedAt: string }>(sql`
      select r.id, r.version_id as "versionId", r.contact_id as "contactId", r.company_id as "companyId",
        r.campaign_id as "campaignId", r.qr_link_id as "qrLinkId", r.owner_id as "ownerId", r.labels, r.answers, r.created_contact as "createdContact",
        r.consent_block_id as "consentBlockId", r.expires_at as "expiresAt", p.notice_version_id as "noticeVersionId",
        to_char(r.submitted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "submittedAt"
      from crm_form_responses r join crm_form_publications p
        on (p.tenant_id, p.form_id, p.version_id) = (r.tenant_id, r.form_id, r.version_id)
      where r.tenant_id = ${tenantId} and r.form_id = ${form.id}
      ${before ? sql`and (r.submitted_at, r.id) < (${before}::timestamptz, ${beforeId}::uuid)` : sql.empty()}
      order by r.submitted_at desc, r.id desc limit ${input.limit + 1}`);
    const responses = rows.slice(0, input.limit);
    const last = responses.at(-1);
    const nextCursor = rows.length > input.limit && last ? `${last.submittedAt}|${last.id}` : null;
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "crm.form.responses_read", targetId: form.id });
    return { responses, count: form.responseCount, nextCursor };
  });
}

/** A response as the screens show it: the person's name, the answers and the questions of the version they answered. */
export type CrmFormAnswer = { id: string; contactId: string; contactName: string | null; personSince: string | null; answers: FormAnswers; blocks: FormBlock[]; submittedAt: string; expiresAt: string; createdContact: boolean };

/** The kept responses of one form, newest first, under the same permission as the list above. Every read is logged. */
async function answerRows(tx: Transaction, tenantId: string, userId: string, formId: string, options: { limit: number; before?: string; beforeId?: string; id?: string; q?: string; week?: boolean; /** A later batch of a read already logged. */ quiet?: boolean }) {
  const like = options.q ? `%${options.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const { rows } = await tx.execute<Omit<CrmFormAnswer, "blocks" | "submittedAt" | "expiresAt" | "personSince"> & { blocks: FormBlock[] | null; submittedAt: string; expiresAt: string | Date; personSince: string | Date | null }>(sql`
    select r.id, r.contact_id as "contactId", nullif(c.name, '') as "contactName", c.created_at as "personSince", r.answers, v.definition->'blocks' as blocks, r.created_contact as "createdContact",
      to_char(r.submitted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "submittedAt", r.expires_at as "expiresAt"
    from crm_form_responses r
      join form_versions v on (v.tenant_id, v.form_id, v.id) = (r.tenant_id, r.form_id, r.version_id)
      left join contacts c on c.tenant_id = r.tenant_id and c.id = r.contact_id and c.erased_at is null
    where r.tenant_id = ${tenantId} and r.form_id = ${formId} and r.expires_at > now()
    ${options.id ? sql`and r.id = ${options.id}::uuid` : sql.empty()}
    ${options.before ? sql`and (r.submitted_at, r.id) < (${options.before}::timestamptz, ${options.beforeId}::uuid)` : sql.empty()}
    ${like ? sql`and (c.name ilike ${like} or exists (select 1 from jsonb_each_text(r.answers) e where e.value ilike ${like}))` : sql.empty()}
    ${options.week ? sql`and r.submitted_at > now() - interval '7 days'` : sql.empty()}
    order by r.submitted_at desc, r.id desc limit ${options.limit}`);
  if (!options.quiet) await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "crm.form.responses_read", targetId: formId });
  return rows.map((row): CrmFormAnswer => ({ ...row, blocks: row.blocks ?? [], expiresAt: new Date(row.expiresAt).toISOString(), personSince: row.personSince ? new Date(row.personSince).toISOString() : null }));
}
const inForm = <T>(db: Database, userId: string, workspace: string, formId: string, run: (tx: Transaction, tenantId: string, form: Awaited<ReturnType<typeof loadCrmForm>>["form"]) => Promise<T>) =>
  withTenant(db, userId, uuidInput.parse(workspace), "crm:forms_manage", async (tx, tenantId) => {
    const { form } = await loadCrmForm(tx, tenantId, uuidInput.parse(formId));
    // A newsletter sign-up form has its own screen and permission.
    if (form.definition.newsletter) throw new AccessError(404, message("CrmForms.errors.notFound"));
    return run(tx, tenantId, form);
  });

/** A page of answers, newest first. The search (name or anything written) and "this week" run over every kept answer. A damaged cursor gives the first page. */
export function listCrmFormAnswers(db: Database, userId: string, workspace: string, formId: string, options: { cursor?: string; q?: string; week?: boolean } = {}) {
  const cursor = cursorInput.safeParse(options.cursor), [at, id] = cursor.success ? cursor.data.split("|") : [];
  const [before, beforeId] = at && Number.isFinite(Date.parse(at)) && uuidInput.safeParse(id).success ? [at, id] : [];
  const q = options.q?.trim().slice(0, 100) || undefined;
  return inForm(db, userId, workspace, formId, async (tx, tenantId, form) => {
    const rows = await answerRows(tx, tenantId, userId, form.id, { limit: 101, before, beforeId, q, week: options.week });
    const answers = rows.slice(0, 100), last = answers.at(-1);
    return { title: form.definition.title, count: form.responseCount, answers, nextCursor: rows.length > 100 && last ? `${last.submittedAt}|${last.id}` : null };
  });
}

export function getCrmFormAnswer(db: Database, userId: string, workspace: string, formId: string, responseId: string) {
  const id = uuidInput.parse(responseId);
  return inForm(db, userId, workspace, formId, async (tx, tenantId, form) => {
    const [answer] = await answerRows(tx, tenantId, userId, form.id, { limit: 1, id });
    if (!answer) throw new AccessError(404, message("CrmForms.errors.notFound"));
    return { title: form.definition.title, answer };
  });
}

/** The kept responses as a spreadsheet file: one column per question of any version answered, cells safe to open. */
/** Every kept answer of one form, read in batches under the answers screen's permission: the file is never cut short. */
async function keptAnswers(tx: Transaction, tenantId: string, userId: string, formId: string, batch: number) {
  const rows: CrmFormAnswer[] = [];
  for (let last: CrmFormAnswer | undefined; ;) {
    const next = await answerRows(tx, tenantId, userId, formId, { limit: batch, before: last?.submittedAt, beforeId: last?.id, quiet: rows.length > 0 });
    rows.push(...next);
    last = next.at(-1);
    if (next.length < batch) return rows;
  }
}

export function exportCrmFormAnswers(db: Database, userId: string, workspace: string, formId: string, batch = 1_000) {
  return inForm(db, userId, workspace, formId, async (tx, tenantId, form) => {
    const rows = await keptAnswers(tx, tenantId, userId, form.id, batch);
    const columns = new Map<string, string>();
    for (const row of rows) for (const block of questions(row.blocks)) if (!columns.has(block.id)) columns.set(block.id, block.label);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "crm.form.responses_export", targetId: form.id });
    return CSV_BOM + csvLine([message("FormAnswers.submittedColumn"), message("FormAnswers.personColumn"), ...columns.values()])
      + rows.map((row) => csvLine([row.submittedAt, row.contactName, ...[...columns.keys()].map((id) => answerText(row.answers[id]))])).join("");
  });
}

/**
 * Every kept answer of every form as [form, submitted, person, question, answer] rows, for the ministry-wide file: archived and retired forms too,
 * however many there are (the forms screen lists only the newest). More than `max` rows is refused, never cut short. Each form's export is logged.
 */
export function exportAllCrmFormAnswerRows(db: Database, userId: string, workspace: string, max: number, batch = 1_000) {
  return withTenant(db, userId, uuidInput.parse(workspace), "crm:forms_manage", async (tx, tenantId) => {
    // Newsletter sign-up forms have their own screen and permission.
    const { rows: forms } = await tx.execute<{ id: string; title: string }>(sql`
      select f.id::text as id, coalesce(nullif(v.definition->>'title', ''), f.name) as title
      from forms f join lateral (select definition from form_versions where tenant_id = f.tenant_id and form_id = f.id
        and status = 'draft' and definition->>'kind' = ${FORM_KIND} order by version desc limit 1) v on true
      where f.tenant_id = ${tenantId} and v.definition->'newsletter' is null
        and exists (select 1 from crm_form_responses r where r.tenant_id = f.tenant_id and r.form_id = f.id and r.expires_at > now())
      order by f.created_at, f.id`);
    const lines: (string | null)[][] = [];
    for (const form of forms) {
      for (const row of await keptAnswers(tx, tenantId, userId, form.id, batch)) {
        for (const block of questions(row.blocks)) if (row.answers[block.id] !== undefined) lines.push([form.title, row.submittedAt, row.contactName, block.label, answerText(row.answers[block.id])]);
        if (lines.length > max) throw new AccessError(400, message("Errors.thisFileIsTooLarge"));
      }
      await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "crm.form.responses_export", targetId: form.id });
    }
    return lines;
  });
}

export function purgeCrmFormResponses(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "crm:forms_manage", async (tx, tenantId) => {
    const { rows: [result] } = await tx.execute<{ removed: number }>(sql`select public.crm_form_purge_expired(${tenantId}) as removed`);
    return result;
  });
}
