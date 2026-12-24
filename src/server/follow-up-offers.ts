import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { catalogItems, communities, followUpOfferKinds, readingPlans } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { message } from "../i18n/messages";
import { bibleScreensEnabled } from "./bible-mode";
import { communitiesEnabled } from "./communities-mode";
import { followUpError } from "./follow-up-cases";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

// U07-01/02. From a follow-up, a ministry asks a person whether they would like one of its communities, courses or reading plans. The question is
// shown to them in the app (nothing is sent), a yes only takes them to the thing, where they join or start it themselves, and a No is final. The
// followup_offer_* definers decide who may ask (owner/admin, or the assigned member) and that follow-up consent stands; what can be named is read
// here with the asker's own access, so nobody can offer what they cannot see.
export type FollowUpOfferKind = typeof followUpOfferKinds[number];
export type FollowUpOfferTarget = { kind: FollowUpOfferKind; id: string; title: string };
export type FollowUpOffer = { id: string; kind: FollowUpOfferKind; targetId: string; title: string; status: "waiting" | "yes" | "no" | "withdrawn" | "unavailable" };
export type MinistryQuestion = { id: string; kind: FollowUpOfferKind; title: string; ministry: string };

export const followUpOfferInput = z.strictObject({ kind: z.enum(followUpOfferKinds), targetId: uuidInput });
export const ministryAnswerInput = z.strictObject({ id: uuidInput, yes: z.boolean() });

async function published(tx: Transaction, tenantId: string, only?: { kind: FollowUpOfferKind; id: string }): Promise<(FollowUpOfferTarget & { path: string })[]> {
  const wants = (kind: FollowUpOfferKind) => !only || only.kind === kind;
  const found: (FollowUpOfferTarget & { path: string })[] = [];
  if (wants("community") && communitiesEnabled()) {
    const rows = await tx.select({ id: communities.id, title: communities.name, slug: communities.slug }).from(communities)
      .where(and(eq(communities.tenantId, tenantId), eq(communities.status, "published"), eq(communities.pricing, "free"), inArray(communities.visibility, ["listed", "unlisted"]),
        only ? eq(communities.id, only.id) : undefined)).orderBy(asc(communities.name)).limit(100);
    found.push(...rows.map((row) => ({ kind: "community" as const, id: row.id, title: row.title, path: `/communities/${row.slug}` })));
  }
  if (wants("course") && freeCatalogEnabled()) {
    const rows = await tx.select({ id: catalogItems.id, title: catalogItems.title, slug: catalogItems.slug }).from(catalogItems)
      .where(and(eq(catalogItems.tenantId, tenantId), eq(catalogItems.kind, "course"), eq(catalogItems.state, "published"), inArray(catalogItems.visibility, ["public", "listed", "unlisted"]),
        only ? eq(catalogItems.id, only.id) : undefined)).orderBy(asc(catalogItems.title)).limit(100);
    found.push(...rows.map((row) => ({ kind: "course" as const, id: row.id, title: row.title, path: `/courses/${row.slug}` })));
  }
  if (wants("plan") && bibleScreensEnabled()) {
    const rows = await tx.select({ id: readingPlans.id, title: sql<string>`${readingPlans.published} ->> 'title'` }).from(readingPlans)
      .where(and(eq(readingPlans.tenantId, tenantId), isNotNull(readingPlans.published), ne(readingPlans.status, "suspended"), only ? eq(readingPlans.id, only.id) : undefined))
      .orderBy(sql`2`).limit(100);
    found.push(...rows.map((row) => ({ kind: "plan" as const, id: row.id, title: row.title, path: `/bible/plans/${row.id}/overview` })));
  }
  return found;
}

/** For one case: whether a question can be asked, what was already asked, and what is left to ask about. */
export async function followUpOffers(db: Database, userId: string, workspace: string, caseId: string) {
  const id = uuidInput.parse(caseId), tenant = uuidInput.parse(workspace);
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId) => {
    const state = (await tx.execute<{ result: { canAsk: boolean; offers: FollowUpOffer[]; taken: string[] } }>(sql`select public.followup_offers_for_case(${tenantId}::uuid, ${id}::uuid) as result`)).rows[0].result;
    const asked = new Set(state.taken);
    const targets = state.canAsk ? (await published(tx, tenantId)).filter((item) => !asked.has(`${item.kind}:${item.id}`)).map(({ kind, id: target, title }) => ({ kind, id: target, title })) : [];
    return { canAsk: state.canAsk, offers: state.offers, targets };
  }).catch(followUpError);
}

export async function askFollowUpOffer(db: Database, userId: string, workspace: string, caseId: string, input: unknown) {
  const id = uuidInput.parse(caseId), tenant = uuidInput.parse(workspace), data = followUpOfferInput.parse(input);
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId) => {
    // Refused before anything else is looked at, so a case that is not the caller's answers the same whatever is named.
    await tx.execute(sql`select public.followup_offers_for_case(${tenantId}::uuid, ${id}::uuid)`);
    const [target] = await published(tx, tenantId, { kind: data.kind, id: data.targetId });
    if (!target) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"), { reason: "target" });
    const made = await tx.execute<{ id: string }>(sql`select public.followup_offer_create(${tenantId}::uuid, ${id}::uuid, ${data.kind}::text, ${data.targetId}::uuid, ${target.title}::text, ${target.path}::text) as id`);
    return { id: made.rows[0].id };
  }).catch(followUpError);
}

/** The signed-in person's questions still waiting for their answer. */
export async function myMinistryQuestions(db: Database, userId: string): Promise<MinistryQuestion[]> {
  return withUser(db, userId, async (tx) => (await tx.execute<{ result: MinistryQuestion[] }>(sql`select public.followup_offers_mine() as result`)).rows[0].result);
}

/** One answer, once. A yes returns where the thing is; joining or starting it stays the person's own step there. */
export async function answerMinistryQuestion(db: Database, userId: string, input: unknown) {
  const data = ministryAnswerInput.parse(input);
  return withUser(db, userId, async (tx) => {
    const path = (await tx.execute<{ path: string }>(sql`select public.followup_offer_answer(${data.id}::uuid, ${data.yes}::boolean) as path`)).rows[0].path;
    return { path: data.yes ? path : null };
  }).catch(followUpError);
}
