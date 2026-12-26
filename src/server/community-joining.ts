import { communityFull } from "./plan-intake";
import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { communities, communityMemberships, workspaceMembers } from "../db/schema";
import { communityInviteHash } from "./community-member-invites";
import { leaveReasons } from "../lib/community-stats";
import type { Answers, Question } from "../lib/questions";
import { can } from "../lib/permissions";
import { message } from "../i18n/messages";
import { communitySlug, listCommunities, changedOnConflict } from "./communities";
import { withCommunityPictures } from "./community-pictures-public";
import { countLandingJoin } from "./connect-landing";
import { landingJoinCode } from "../lib/connect-landing";
import { AccessError } from "./permissions";
import { isMinistryClosing, withUser } from "./tenancy";

// PR 3 (C05/C06/C08). Visitors and members never query community tables directly: public page data, Discover and
// joining go through the SECURITY DEFINER functions of migration 0036, which return only public fields.
export type PublicCommunity = { id: string; slug: string; name: string; tagline: string | null; description: string | null; hostName: string; pricing: string;
  visibility: string; allowOpen: boolean; allowApply: boolean; allowInvite: boolean; rulesList: string[]; rulesVersion: number;
  joinQuestions: Question[]; questionsVersion: number; invited: boolean };
export type DiscoverItem = { id: string; slug: string; name: string; tagline: string | null; hostName: string; pricing: string; admission: string[]; updatedAt: string };
const inviteToken = z.string().regex(/^(?:m_)?[a-f0-9]{64}$/);

/** Public page data, or null when the community is not published or not visible (hidden without a valid invitation). */
export async function getPublicCommunity(db: Database, slug: string, invite?: string): Promise<PublicCommunity | null> {
  const parsed = communitySlug.safeParse(slug);
  if (!parsed.success) return null;
  const hash = invite && inviteToken.safeParse(invite).success ? communityInviteHash(invite) : null;
  return db.transaction(async (tx) => (await tx.execute<{ v: PublicCommunity | null }>(sql`select public.community_public(${parsed.data}, ${hash}) as v`)).rows[0]?.v ?? null);
}

const answersInput = z.record(z.string().regex(/^[a-z0-9]{8}$/), z.union([z.string().max(2000), z.array(z.string().max(100)).max(20)]));
const enterInput = z.object({ rulesVersion: z.number().int().min(0), questionsVersion: z.number().int().min(0).default(0), answers: answersInput.default({}),
  adult: z.boolean(), invite: inviteToken.optional(), inviteId: z.uuid().optional(), qr: landingJoinCode.optional() }).strict();
// Not found, wrong address, expired and revoked invitations share one answer; so do "closed" and "banned".
const refusals = {
  not_found: () => new AccessError(404, message("Errors.communityNotFound")),
  invite_invalid: () => new AccessError(404, message("Errors.inviteInvalid")),
  rules_changed: () => new AccessError(409, message("Errors.communityRulesChanged")),
  questions_changed: () => new AccessError(409, message("Errors.communityQuestionsChanged")),
  answers_invalid: () => new AccessError(400, message("Errors.communityAnswersInvalid")),
  already_applied: () => new AccessError(409, message("Errors.communityAlreadyApplied")),
  adult_required: () => new AccessError(409, message("Errors.adultConfirmationRequired")),
  not_allowed: () => new AccessError(409, message("Errors.communityJoinUnavailable")),
  banned: () => new AccessError(409, message("Errors.communityJoinUnavailable")),
} as const;

/** Trims answers and drops empty ones; the database then checks them against the community's current questions. */
export function cleanAnswers(answers: Record<string, string | string[]>): Answers {
  const out: Answers = {};
  for (const [id, value] of Object.entries(answers)) {
    const cleaned = Array.isArray(value) ? value.map((v) => v.trim()).filter(Boolean) : value.trim();
    if (cleaned.length) out[id] = cleaned;
  }
  return out;
}

/** Open join, application (when approval is on), or redemption of a personal invitation (by link token or by id). */
export async function enterCommunity(db: Database, userId: string, slug: string, raw: unknown) {
  const input = enterInput.parse(raw), parsed = communitySlug.parse(slug), answers = JSON.stringify(cleanAnswers(input.answers));
  const outcome = await withUser(db, userId, async (tx) => {
    // Asked first, so the lock is held while the join is made. Only a join that adds a member is refused: an application waits for the ministry.
    const full = await communityFull(tx, parsed);
    const o = (await tx.execute<{ o: string }>(sql`select public.community_enter(${parsed}, ${input.rulesVersion},
    ${input.questionsVersion}, ${answers}::jsonb, ${input.adult}, ${input.invite ? communityInviteHash(input.invite) : null}, ${input.inviteId ?? null}::uuid) as o`)).rows[0].o;
    // The join is undone with the transaction.
    if (full && o === "joined") throw new AccessError(409, message("Errors.communityFull"), { reason: "full" });
    // C20: a new open join from a QR page's recommended community adds one to that page's count (no person is linked; a failure never blocks the join).
    if (o === "joined" && input.qr && !input.invite && !input.inviteId) await countLandingJoin(tx, input.qr, parsed);
    return o;
  }).catch(changedOnConflict);
  if (outcome === "joined" || outcome === "already_member" || outcome === "applied") return { outcome } as const;
  throw (refusals[outcome as keyof typeof refusals] ?? refusals.not_allowed)();
}

const leaveInput = z.object({ reason: z.enum(leaveReasons).optional(), other: z.string().trim().min(1).max(200).refine(v => v.isWellFormed() && !v.includes("\u0000")).optional() }).strict()
  .refine(v => v.other === undefined || v.reason === "other");
/** A member leaves, optionally saying why (fixed list; short free text only with "other"). The reason is readable by owners and admins and is deleted with the person. */
export async function leaveCommunity(db: Database, userId: string, slug: string, raw: unknown) {
  const input = leaveInput.parse(raw), parsed = communitySlug.parse(slug);
  const outcome = await withUser(db, userId, async (tx) => (await tx.execute<{ o: string }>(sql`select public.community_leave(${parsed}, ${input.reason ?? null}, ${input.other ?? null}) as o`)).rows[0].o);
  if (outcome === "left") return { outcome } as const;
  if (outcome === "owner") throw new AccessError(409, message("Errors.somethingWentWrongPleaseTryAgain"), { code: "OWNER_CANNOT_LEAVE" });
  throw new AccessError(404, message("Errors.workspaceUnavailable"));
}

/** The community, if the caller is an active member (member RLS path); otherwise null. */
export async function activeMembership(db: Database, userId: string, slug: string) {
  const parsed = communitySlug.safeParse(slug);
  if (!parsed.success) return null;
  return withUser(db, userId, async (tx) => {
    const [row] = await tx.select({ id: communities.id, name: communities.name, slug: communities.slug, rulesList: communities.rulesList }).from(communities)
      .innerJoin(communityMemberships, and(eq(communityMemberships.tenantId, communities.tenantId), eq(communityMemberships.communityId, communities.id)))
      .where(and(eq(communities.slug, parsed.data), eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active")));
    return row ?? null;
  });
}

const discoverInput = z.object({ q: z.string().trim().max(80).optional(), open: z.boolean().optional(), after: z.string().max(200).optional() }).strict();
export const discoverPageSize = 24;

/** `requireApproval` applies the platform approval rule (the same as the unified Discover search); it is on only when the Discover gate is open, so the launch switch moves both lists together. */
export async function listDiscover(db: Database, raw: unknown, opts: { requireApproval?: boolean } = {}) {
  const input = discoverInput.parse(raw);
  let after: string | null = null, afterId: string | null = null;
  if (input.after) {
    const [at, id] = Buffer.from(input.after, "base64url").toString().split("|");
    if (at && !Number.isNaN(new Date(at).getTime()) && z.uuid().safeParse(id).success) { after = at; afterId = id; }
  }
  const rows = await db.transaction(async (tx) => (await tx.execute<{ v: DiscoverItem }>(opts.requireApproval
    ? sql`select public.discover_communities_approved(${input.q ?? ""}, ${input.open ?? false}, ${after}::timestamptz, ${afterId}::uuid, ${discoverPageSize + 1}) as v`
    : sql`select public.discover_communities(${input.q ?? ""}, ${input.open ?? false}, ${after}::timestamptz, ${afterId}::uuid, ${discoverPageSize + 1}) as v`)).rows.map((r) => r.v));
  const items = await withCommunityPictures(db, rows.slice(0, discoverPageSize)), last = items.at(-1);
  return { items, next: rows.length > discoverPageSize && last ? Buffer.from(`${last.updatedAt}|${last.id}`).toString("base64url") : null };
}

export type MyInvite = { inviteId: string; slug: string; name: string; expiresAt: string; rulesList: string[]; rulesVersion: number; joinQuestions: Question[]; questionsVersion: number };
export type MyApplication = { id: string; slug: string; name: string; status: "pending" | "info_requested" | "declined"; infoRequest: string | null;
  answers: Answers; questionsVersion: number; joinQuestions: Question[]; currentQuestionsVersion: number; updatedAt: string; canApply: boolean };

/** The published communities the person is an active member of, for the Settings pop-up's profile section (one member-path query, no invitations or hosted lists). */
/** Shared within one page render (the ministry layout asks twice when it builds the Settings menu); route handlers read it each call. */
export const joinedCommunities = cache(function joinedCommunities(db: Database, userId: string) {
  return withUser(db, userId, (tx) => tx.select({ slug: communities.slug, name: communities.name, memberCount: communities.memberCount, chatEnabled: communities.chatEnabled, dmPolicy: communities.dmPolicy }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
    .orderBy(communities.name));
});

/** Joined (member path), Invited (definer, matched to the verified email), Applications (definer, own only, no reviewer notes)
 * and Hosted (staff path per ministry). */
const communitiesOf = async (db: Database, userId: string, tenants: readonly string[]) => (await Promise.all(tenants.map((tenantId) => listCommunities(db, userId, tenantId)
  .catch((error: unknown) => { if (isMinistryClosing(error)) return []; throw error; }))))
  .flat().map((c) => ({ tenantId: c.tenantId, id: c.id, slug: c.slug, name: c.name, status: c.status }));
/** The community at `slug` when the person may set it up (communities:manage in its ministry, whatever their role inside the community), else undefined. */
export async function hostedCommunity(db: Database, userId: string, slug: string) {
  const managed = await withUser(db, userId, (tx) => tx.select({ tenantId: workspaceMembers.tenantId, role: workspaceMembers.roleId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId)));
  return (await communitiesOf(db, userId, managed.filter((m) => can(m.role, "communities:manage")).map((m) => m.tenantId))).find((c) => c.slug === slug);
}
export async function myCommunities(db: Database, userId: string) {
  const { joined, invited, applications, managed } = await withUser(db, userId, async (tx) => ({
    joined: await tx.select({ slug: communities.slug, name: communities.name, role: communityMemberships.role, visibility: communities.visibility, archivedAt: communities.archivedAt }).from(communityMemberships)
      .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
      .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
      .orderBy(communities.name),
    invited: (await tx.execute<{ v: MyInvite }>(sql`select public.community_my_invites() as v`)).rows.map((r) => r.v),
    applications: (await tx.execute<{ v: MyApplication }>(sql`select public.community_my_applications() as v`)).rows.map((r) => r.v),
    managed: (await tx.select({ tenantId: workspaceMembers.tenantId, role: workspaceMembers.roleId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId)))
      .filter((m) => can(m.role, "communities:manage")).map((m) => m.tenantId),
  }));
  const hosted = await communitiesOf(db, userId, managed);
  return { joined, invited, applications, hosted };
}

const applicationUpdate = z.discriminatedUnion("action", [
  z.object({ action: z.literal("withdraw") }).strict(),
  z.object({ action: z.literal("dismiss") }).strict(),
  z.object({ action: z.literal("resubmit"), questionsVersion: z.number().int().min(0), answers: answersInput }).strict(),
]);
const applicationRefusals = {
  not_found: () => new AccessError(404, message("Errors.applicationNotFound")),
  invalid_state: () => new AccessError(409, message("Errors.applicationChanged")),
  questions_changed: () => new AccessError(409, message("Errors.communityQuestionsChanged")),
  answers_invalid: () => new AccessError(400, message("Errors.communityAnswersInvalid")),
} as const;

/** The applicant withdraws, or resubmits answers after the community asked for more information. */
export async function updateMyApplication(db: Database, userId: string, applicationId: string, raw: unknown) {
  const id = z.uuid().parse(applicationId), input = applicationUpdate.parse(raw);
  const answers = input.action === "resubmit" ? JSON.stringify(cleanAnswers(input.answers)) : "{}";
  const version = input.action === "resubmit" ? input.questionsVersion : null;
  const outcome = await withUser(db, userId, async (tx) => (await tx.execute<{ o: string }>(sql`select public.community_application_update(${id}::uuid,
    ${input.action}, ${answers}::jsonb, ${version}) as o`)).rows[0].o);
  if (outcome === "updated") return { outcome } as const;
  throw (applicationRefusals[outcome as keyof typeof applicationRefusals] ?? applicationRefusals.invalid_state)();
}

/** The invited person declines: the invitation and its link stop working. */
export async function declineMyInvite(db: Database, userId: string, inviteId: string, raw: unknown) {
  z.object({}).strict().parse(raw);
  const id = z.uuid().parse(inviteId);
  const outcome = await withUser(db, userId, async (tx) => (await tx.execute<{ o: string }>(sql`select public.community_invite_decline(${id}::uuid) as o`)).rows[0].o);
  if (outcome !== "declined") throw new AccessError(404, message("Errors.inviteInvalid"));
  return { outcome } as const;
}
