import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { contacts, crmContactStars } from "../db/schema";
import { message } from "../i18n/messages";
import { customFieldKey, type FieldDefinition } from "../lib/crm-fields";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

/**
 * Starred people (0194, founder decision 4 Dec 2026). Each member stars people for themselves only: row-level security keeps every read and
 * write to the caller's own rows, and every query here also names the caller, so a missing setting can never widen it. Anyone who may read
 * people may star them. A personal list preference: no audit row, no activity entry.
 */
const starInput = z.object({ starred: z.boolean() }).strict();
const contactMissing = () => new AccessError(404, message("Errors.thisContactIsNotAvailableInThisWorkspace"));

/** Star ({ starred: true }) or unstar one person for the caller. Idempotent. */
export async function setContactStar(db: Database, user: string, workspace: string, contactId: string, raw: unknown) {
  const contact = z.uuid().parse(contactId);
  const { starred } = starInput.parse(raw);
  return withTenant(db, user, z.uuid().parse(workspace), "contacts:read", async (tx, tenant) => {
    const [person] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.tenantId, tenant), eq(contacts.id, contact), isNull(contacts.erasedAt)));
    if (!person) throw contactMissing();
    if (starred) await tx.insert(crmContactStars).values({ tenantId: tenant, userId: user, contactId: contact }).onConflictDoNothing();
    else await tx.delete(crmContactStars).where(and(eq(crmContactStars.tenantId, tenant), eq(crmContactStars.userId, user), eq(crmContactStars.contactId, contact)));
    return { starred };
  });
}

/** Which of `ids` the caller has starred, inside the caller's tenant transaction. */
export async function starredAmong(tx: Transaction, tenant: string, user: string, ids: readonly string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await tx.select({ id: crmContactStars.contactId }).from(crmContactStars)
    .where(and(eq(crmContactStars.tenantId, tenant), eq(crmContactStars.userId, user), inArray(crmContactStars.contactId, [...ids])));
  return new Set(rows.map((row) => row.id));
}

/** The People filter `starred is true/false`: the caller's own stars (the RLS setting names the caller; the policy enforces it too). */
export function starredCondition(tenantId: string, value: string) {
  const starred = sql`exists (select 1 from public.crm_contact_stars s where s.tenant_id = ${tenantId} and s.contact_id = contacts.id
    and s.user_id = nullif(current_setting('app.user_id', true), ''))`;
  return value === "false" ? sql`not ${starred}` : starred;
}

/**
 * The People filter `followUp is true/false`: people with an open follow-up case (requested, awaiting assignment, assigned or attempted). The cases' own row policy
 * decides which the caller sees: owners and admins every open case, a member only the ones assigned to them; anyone else sees none, so the filter matches nobody.
 */
export function followUpCondition(tenantId: string, value: string) {
  const open = sql`exists (select 1 from public.followup_cases f where f.tenant_id = ${tenantId} and f.contact_id = contacts.id
    and f.state in ('requested', 'awaiting_assignment', 'assigned', 'attempted'))`;
  return value === "false" ? sql`not ${open}` : open;
}

/**
 * The ministry's person tags: Harvest has no built-in tags, so a "tag" is an option of a person select or multi-select field the ministry
 * defined (for instance a Relationship field with Partner, Volunteer and Leader). Returns the most used options, most used first, ties by the
 * field's position and then the option's order, each with the filter that lists the people carrying it.
 */
export type PersonTag = { field: string; value: string; label: string; count: number };
export async function topPersonTags(tx: Transaction, tenant: string, definitions: readonly FieldDefinition[], limit = 2): Promise<PersonTag[]> {
  const fields = definitions.filter((field) => !field.archivedAt && (field.type === "select" || field.type === "multi_select"));
  if (!fields.length) return [];
  const { rows } = await tx.execute<{ field_id: string; value: string; n: number }>(sql`
    select v.field_id::text as field_id, o.value, count(*)::int as n from public.crm_field_values v
      join public.contacts c on c.tenant_id = v.tenant_id and c.id = v.contact_id and c.erased_at is null
      cross join lateral unnest(v.value_options) as o(value)
    where v.tenant_id = ${tenant}::uuid and v.object_type = 'person' and v.field_id in (${sql.join(fields.map((field) => sql`${field.id}::uuid`), sql`, `)})
    group by 1, 2`);
  return rankTags(fields, rows.map((row) => ({ fieldId: row.field_id, value: row.value, count: Number(row.n) })), limit);
}

/** Pure ranking for `topPersonTags` (unit-tested): most used first; ties by field position, then option order; unknown options are dropped. */
export function rankTags(fields: readonly Pick<FieldDefinition, "id" | "key" | "options">[], counts: readonly { fieldId: string; value: string; count: number }[], limit = 2): PersonTag[] {
  const ranked = counts.flatMap((row) => {
    const fieldIndex = fields.findIndex((field) => field.id === row.fieldId);
    const field = fields[fieldIndex], optionIndex = field ? field.options.findIndex((option) => option.value === row.value) : -1;
    return field && optionIndex >= 0 && row.count > 0 ? [{ tag: { field: customFieldKey(field.key), value: row.value, label: field.options[optionIndex].label, count: row.count }, fieldIndex, optionIndex }] : [];
  });
  ranked.sort((a, b) => b.tag.count - a.tag.count || a.fieldIndex - b.fieldIndex || a.optionIndex - b.optionIndex);
  return ranked.slice(0, limit).map((item) => item.tag);
}
