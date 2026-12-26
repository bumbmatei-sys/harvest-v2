import { and, asc, desc, eq, getTableColumns, gt, isNull, lte, or, sql } from "drizzle-orm";
import { checkCapacity, checkNewCommunityMember } from "./plans";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, communities, communityCategories, communityInvites, communityPosts, communityMemberships, discoverListings, entitlements, reservedCommunitySlugs, users, workspaces } from "../db/schema";
import { questionSet } from "../lib/questions";
import { categoryInput, forumLimits, forumPostingValues } from "../lib/forum";
import { normaliseBannedWords } from "../lib/moderation";
import { refreshDiscoverListing } from "./discover/refresh";
import { discoverEligible, emailHash, emailHint, hashSecret, listingFor, newInviteToken } from "../lib/community-listing";
import { communityStaffRoles, type CommunityRole } from "../lib/community-permissions";
import { communityAddressLocked, readyToPublish } from "../lib/community-editor";
import { suppressSmall } from "../lib/connect-retention";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

// ADR 0013 (C02/C03). Owner-side services run in withTenant (staff RLS path); member access runs in
// withUser (member RLS path). Paid pricing is refused until the Commerce gate (C17).
export const communitySlug = z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/)
  .refine((slug) => !(reservedCommunitySlugs as readonly string[]).includes(slug));
// C15c: `/communities/unsubscribe` is the email confirmation page, so no new or renamed community may take that slug.
// Enforced here only; adding it to the database check needs a migration (recorded as a follow-up in communities-c15c.md).
const newCommunitySlug = communitySlug.refine((slug) => slug !== "unsubscribe");
const name = z.string().trim().min(1).max(80);
const tagline = z.string().trim().min(1).max(160);
const description = z.string().trim().min(1).max(2000);
const rulesList = z.array(z.string().trim().min(1).max(300)).max(20);
/** Per-ministry cap on communities (ADR 0013 §4a), so one ministry cannot reserve addresses without limit. */
export const communityLimit = 50;

const createInput = z.object({ name, slug: newCommunitySlug, tagline: tagline.optional() }).strict();
const updateInput = z.object({
  version: z.number().int().min(1),
  name: name.optional(), slug: newCommunitySlug.optional(), tagline: tagline.nullable().optional(),
  visibility: z.enum(["listed", "unlisted", "hidden"]).optional(),
  pricing: z.enum(["free", "paid"]).optional(),
  allowOpen: z.boolean().optional(), allowApply: z.boolean().optional(),
  allowInvite: z.boolean().optional(), allowEntitlement: z.boolean().optional(),
  description: description.nullable().optional(), rulesList: rulesList.optional(), joinQuestions: questionSet.optional(), discoverOptIn: z.boolean().optional(),
  forumPosting: z.enum(forumPostingValues).optional(),
  // C12a: held content.
  holdFirstPosts: z.boolean().optional(), bannedWords: z.array(z.string().max(200)).max(200).optional(),
  // C15a: the welcome card's message and the introductions category.
  welcomeMessage: z.string().trim().min(1).max(1000).nullable().optional(), introCategoryId: z.uuid().nullable().optional(),
}).strict();
const grantInput = z.object({ userId: z.string().min(1).max(200), validUntil: z.iso.datetime().optional(), reason: z.string().trim().min(1).max(200).optional() }).strict();
const revokeInput = z.object({}).strict();

const addressLockViolation = (error: unknown) => [(error as { cause?: { constraint?: string } })?.cause?.constraint, (error as { constraint?: string })?.constraint].includes("community_address_locked");
const uniqueViolation = (error: unknown) => (error as { cause?: { code?: string } })?.cause?.code === "23505" || (error as { code?: string })?.code === "23505";

// Every column the owner-side reads and writes may return. memberCount (0268) stays out: the row holds the exact number, and a count of 1 to 4 is
// withheld even from owners. Read it only through activeMemberCounts.
const { memberCount, ...communityColumns } = getTableColumns(communities);
void memberCount;
async function ownCommunity(tx: Transaction, tenantId: string, communityId: string) {
  const [row] = await tx.select(communityColumns).from(communities).where(and(eq(communities.tenantId, tenantId), eq(communities.id, communityId)));
  if (!row) throw new AccessError(404, message("Errors.communityNotFound"));
  return row;
}

export async function createCommunity(db: Database, userId: string, workspace: string, raw: unknown) {
  const input = createInput.parse(raw);
  try {
    return await withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(communities).where(eq(communities.tenantId, tenantId));
      if (n >= communityLimit) throw new AccessError(409, message("Errors.communityDraftLimit"));
      await checkCapacity(tx, tenantId, "communities", 1);
      const [row] = await tx.insert(communities).values({ tenantId, slug: input.slug, name: input.name, tagline: input.tagline ?? null, createdBy: userId }).returning(communityColumns);
      await checkNewCommunityMember(tx, tenantId, userId);
      await tx.insert(communityMemberships).values({ tenantId, communityId: row.id, userId, role: "owner", status: "active", joinedAt: new Date() });
      // Every community starts with a "General" forum category (PR 4b).
      await tx.insert(communityCategories).values({ tenantId, communityId: row.id, name: message("CommunityForum.defaultCategory"), position: 0 });
      await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.create", targetId: row.id });
      return row;
    });
  } catch (error) {
    if (uniqueViolation(error)) throw new AccessError(409, message("Errors.communitySlugTaken"));
    throw error;
  }
}

/** The ministry's communities. */
export function listCommunities(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:read", (tx, tenantId) =>
    tx.select(communityColumns).from(communities).where(eq(communities.tenantId, tenantId)).orderBy(communities.createdAt));
}

/** The ministry's communities whose name matches, for the global search. Same right as the list. */
export async function searchCommunitiesByName(db: Database, userId: string, workspace: string, q: string, limit: number) {
  const wanted = q.toLocaleLowerCase();
  return (await listCommunities(db, userId, workspace)).filter((row) => row.name.toLocaleLowerCase().includes(wanted)).slice(0, limit);
}

/**
 * Active members per community of a ministry, for the owner's "Who can open this" screen: the counts of the given communities only, read in the manage path (owners and admins).
 * A count of 1 to 4 is withheld (null, the small-group rule) so it cannot point at one person; zero and 5 or more are shown. Never who they are.
 */
export function activeMemberCounts(db: Database, userId: string, workspace: string, ids: readonly string[]) {
  const wanted = [...new Set(ids.filter((id) => z.uuid().safeParse(id).success))].slice(0, communityLimit);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const counts: Record<string, number | null> = Object.fromEntries(wanted.map((id) => [id, 0]));
    if (wanted.length === 0) return counts;
    // The kept count on the community row (0268), one read for all of them.
    const rows = await tx.select({ id: communities.id, n: communities.memberCount }).from(communities)
      .where(and(eq(communities.tenantId, tenantId), sql`${communities.id} = any(${`{${wanted.join(",")}}`}::uuid[])`));
    for (const row of rows) counts[row.id] = suppressSmall(row.n);
    return counts;
  });
}

export async function updateCommunity(db: Database, userId: string, workspace: string, communityId: string, raw: unknown) {
  const { version, ...changes } = updateInput.parse(raw);
  if (changes.bannedWords) {
    try { changes.bannedWords = normaliseBannedWords(changes.bannedWords); } catch { throw new AccessError(400, message("Errors.bannedWordsInvalid")); }
  }
  if (changes.pricing === "paid") throw new AccessError(409, message("Errors.paidCommunitiesUnavailable"));
  const id = z.uuid().parse(communityId);
  try {
  return await withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const current = await ownCommunity(tx, tenantId, id);
    if (current.archivedAt) throw new AccessError(409, message("Errors.communityArchived"));
    // The address is part of every shared link, QR code and invitation: it can change only until the community is first published (0128;
    // the database refuses it too), so an unpublish and republish never breaks a link.
    if (changes.slug !== undefined && changes.slug !== current.slug && communityAddressLocked(current)) throw new AccessError(409, message("Errors.communitySlugLocked"));
    if (changes.introCategoryId) {
      const [category] = await tx.select({ id: communityCategories.id }).from(communityCategories)
        .where(and(eq(communityCategories.tenantId, tenantId), eq(communityCategories.communityId, id), eq(communityCategories.id, changes.introCategoryId)));
      if (!category) throw new AccessError(400, message("Errors.forumInputInvalid"));
    }
    // A published community must keep meeting the publish checklist (review finding on #58).
    if (current.status === "published" && !readyToPublish({ ...current, ...changes })) throw new AccessError(409, message("Errors.communityNotReady"));
    // A rules or questions change bumps its version, so earlier acceptances and open join dialogs no longer count.
    const changed = <T,>(next: T | undefined, before: T) => next !== undefined && JSON.stringify(next) !== JSON.stringify(before);
    const bumps = { ...(changed(changes.rulesList, current.rulesList) ? { rulesVersion: current.rulesVersion + 1 } : {}),
      ...(changed(changes.joinQuestions, current.joinQuestions) ? { questionsVersion: current.questionsVersion + 1 } : {}) };
    const [row] = await tx.update(communities).set({ ...changes, ...bumps, version: version + 1, updatedAt: new Date() })
      .where(and(eq(communities.tenantId, tenantId), eq(communities.id, id), eq(communities.version, version))).returning(communityColumns);
    if (!row) throw new AccessError(409, message("Errors.communityChanged"));
    await syncListing(tx, tenantId, id);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.update", targetId: id, metadata: { fields: Object.keys(changes).sort().join(",") } });
    return row;
  });
  } catch (error) {
    if (uniqueViolation(error)) throw new AccessError(409, message("Errors.communitySlugTaken"));
    // A publish that committed between the read above and this write: the database lock refuses the address change.
    if (addressLockViolation(error)) throw new AccessError(409, message("Errors.communitySlugLocked"));
    throw error;
  }
}

/**
 * Takes the person's account row and then their place in one community before any of their community rows, the order account deletion and
 * public.community_enter use (0272). Answers false when the account was deleted: deletion keeps a tombstone row with this address.
 */
export async function lockPerson(tx: Transaction, communityId: string, userId: string) {
  const { rows } = await tx.execute(sql`select 1 from users where id = ${userId} and email not like 'deleted-%@deleted.invalid' for key share`);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('community-person:' || ${communityId}::uuid::text || ':' || ${userId}, 0))`);
  return rows.length > 0;
}

/** Two requests created the same row at once: the caller reloads and sees it, instead of a server error. */
export function changedOnConflict(error: unknown): never {
  let cause = error as { code?: string; cause?: unknown } | undefined;
  while (cause && cause.code !== "23505") cause = cause.cause as typeof cause;
  if (cause) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
  throw error;
}

/** Grants a person access to a community (admin grant) and activates their membership. Banned members stay banned. */
export async function grantCommunityAccess(db: Database, userId: string, workspace: string, communityId: string, raw: unknown) {
  const input = grantInput.parse(raw);
  const id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    await ownCommunity(tx, tenantId, id);
    if (!await lockPerson(tx, id, input.userId)) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    const where = and(eq(communityMemberships.tenantId, tenantId), eq(communityMemberships.communityId, id), eq(communityMemberships.userId, input.userId));
    const [membership] = await tx.select().from(communityMemberships).where(where).for("update");
    if (membership?.status === "banned") throw new AccessError(409, message("Errors.communityMemberBanned"));
    const now = new Date();
    if (membership?.status !== "active") await checkNewCommunityMember(tx, tenantId, input.userId);
    if (!membership) await tx.insert(communityMemberships).values({ tenantId, communityId: id, userId: input.userId, role: "member", status: "active", joinedAt: now });
    // Reactivation never restores a former staff role; staff roles are granted explicitly (review finding on #57).
    else if (membership.status !== "active") await tx.update(communityMemberships).set({ status: "active", role: "member", joinedAt: now, updatedAt: now }).where(where);
    const [grant] = await tx.insert(entitlements).values({ tenantId, userId: input.userId, resourceType: "community", resourceId: id, source: "admin_grant",
      grantedBy: userId, validUntil: input.validUntil ? new Date(input.validUntil) : null, reason: input.reason ?? null }).returning();
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.access_grant", targetId: id, metadata: { source: "admin_grant", entitlementId: grant.id } });
    return grant;
    // Account deletion takes the ministry's ownership lock before the person's account row, then locks its owners' rows (ours may be one).
  }, { changesOwnership: true }).catch(changedOnConflict);
}

export async function revokeEntitlement(db: Database, userId: string, workspace: string, entitlementId: string, raw: unknown) {
  revokeInput.parse(raw);
  const id = z.uuid().parse(entitlementId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const now = new Date();
    const [row] = await tx.update(entitlements).set({ revokedAt: now, revokedBy: userId })
      .where(and(eq(entitlements.tenantId, tenantId), eq(entitlements.id, id), isNull(entitlements.revokedAt))).returning();
    if (!row) throw new AccessError(404, message("Errors.entitlementNotFound"));
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.access_revoke", targetId: row.resourceId, metadata: { entitlementId: id } });
    return row;
  });
}

export type CommunityAccess = { allowed: boolean; role: CommunityRole | null; sources: string[] };

/**
 * Effective access for the signed-in person (member RLS path): an ACTIVE membership, plus either a staff
 * community role or at least one valid, unrevoked grant. The union of grants decides; ending one keeps the rest.
 */
export function communityAccess(db: Database, viewerId: string, communityId: string): Promise<CommunityAccess> {
  const id = z.uuid().parse(communityId);
  return withUser(db, viewerId, async (tx) => {
    const [membership] = await tx.select().from(communityMemberships).where(and(eq(communityMemberships.communityId, id), eq(communityMemberships.userId, viewerId)));
    if (!membership || membership.status !== "active") return { allowed: false, role: null, sources: [] };
    const now = new Date();
    // Only grants issued by the community's own ministry count (review finding on #57).
    const grants = await tx.select({ source: entitlements.source }).from(entitlements).where(and(
      eq(entitlements.tenantId, membership.tenantId), eq(entitlements.userId, viewerId), eq(entitlements.resourceType, "community"), eq(entitlements.resourceId, id),
      isNull(entitlements.revokedAt), lte(entitlements.validFrom, now), or(isNull(entitlements.validUntil), gt(entitlements.validUntil, now))));
    const role = membership.role as CommunityRole, sources = grants.map((g) => g.source).sort();
    return { allowed: communityStaffRoles.includes(role) || sources.length > 0, role, sources };
  });
}

const publishInput = z.object({ version: z.number().int().min(1), published: z.boolean() }).strict();

export function getCommunity(db: Database, userId: string, workspace: string, communityId: string) {
  const id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:read", (tx, tenantId) => ownCommunity(tx, tenantId, id));
}

/** Members of one community for its ministry's owners and admins: display name, role and status only, never contact details. */
export function listCommunityMembers(db: Database, userId: string, workspace: string, communityId: string) {
  const id = z.uuid().parse(communityId);
  // The roster (including pending and banned people) is limited to managers, not every ministry role (review on #58).
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    await ownCommunity(tx, tenantId, id);
    // M20: whether a moderator may answer support conversations (owners and admins always can).
    return tx.select({ userId: communityMemberships.userId, name: users.name, role: communityMemberships.role, status: communityMemberships.status, canManageSupport: communityMemberships.canManageSupport })
      .from(communityMemberships).innerJoin(users, eq(users.id, communityMemberships.userId))
      .where(and(eq(communityMemberships.tenantId, tenantId), eq(communityMemberships.communityId, id)))
      .orderBy(asc(communityMemberships.createdAt));
  });
}

/** Publishes or unpublishes after the server-side checklist; archived communities can be neither published nor unpublished. */
export async function publishCommunity(db: Database, userId: string, workspace: string, communityId: string, raw: unknown) {
  const { version, published } = publishInput.parse(raw);
  const id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const current = await ownCommunity(tx, tenantId, id);
    if (current.version !== version) throw new AccessError(409, message("Errors.communityChanged"));
    if (current.archivedAt) throw new AccessError(409, message("Errors.communityArchived"));
    if (current.status === "archived" || (published && !readyToPublish(current))) throw new AccessError(409, message("Errors.communityNotReady"));
    const [row] = await tx.update(communities).set({ status: published ? "published" : "draft", version: version + 1, updatedAt: new Date() })
      .where(and(eq(communities.tenantId, tenantId), eq(communities.id, id), eq(communities.version, version))).returning(communityColumns);
    if (!row) throw new AccessError(409, message("Errors.communityChanged"));
    await syncListing(tx, tenantId, id);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: published ? "community.publish" : "community.unpublish", targetId: id });
    return row;
  });
}

/**
 * Keeps the Discover projection in step with the community, in the caller's transaction (ADR 0013 §7):
 * a row exists only while the community is published, Listed, opted in and its ministry is eligible.
 */
export async function syncListing(tx: Transaction, tenantId: string, communityId: string) {
  const [c] = await tx.select().from(communities).where(and(eq(communities.tenantId, tenantId), eq(communities.id, communityId)));
  const [host] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
  const listing = c && host ? listingFor(c, host.name, discoverEligible(tenantId)) : null;
  const key = and(eq(discoverListings.resourceType, "community"), eq(discoverListings.resourceId, communityId));
  if (!listing) { await tx.delete(discoverListings).where(key); await refreshDiscoverListing(tx, tenantId, "community", communityId); return; }
  const values = { ...listing, updatedAt: new Date() };
  await tx.insert(discoverListings).values(values).onConflictDoUpdate({ target: [discoverListings.resourceType, discoverListings.resourceId], set: values });
  // Unified Discover: category, language, audience, review state and the material-change hash, in the same transaction.
  await refreshDiscoverListing(tx, tenantId, "community", communityId);
}

const inviteInput = z.object({ email: z.email().max(320) }).strict();
const inviteDays = 14;
export type InviteStatus = "pending" | "redeemed" | "declined" | "revoked" | "expired";

/** Creates a personal invitation link (C08). The token is returned once, inside the path; only hashes are stored. */
export async function createInvite(db: Database, userId: string, workspace: string, communityId: string, raw: unknown) {
  const { email } = inviteInput.parse(raw), id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const community = await ownCommunity(tx, tenantId, id);
    const token = newInviteToken(), expiresAt = new Date(Date.now() + inviteDays * 864e5), hash = emailHash(email);
    // A new invitation for the same address replaces the open one (including an expired one).
    await tx.update(communityInvites).set({ revokedAt: new Date() }).where(and(eq(communityInvites.tenantId, tenantId), eq(communityInvites.communityId, id),
      eq(communityInvites.emailHash, hash), isNull(communityInvites.redeemedAt), isNull(communityInvites.revokedAt)));
    const [row] = await tx.insert(communityInvites).values({ tenantId, communityId: id, emailHash: hash, emailHint: emailHint(email),
      tokenHash: hashSecret(token), createdBy: userId, expiresAt }).returning();
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.invite_create", targetId: id, metadata: { inviteId: row.id } });
    return { id: row.id, path: `/communities/${community.slug}?invite=${token}`, expiresAt, emailHint: row.emailHint };
  });
}

export function listInvites(db: Database, userId: string, workspace: string, communityId: string) {
  const id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    await ownCommunity(tx, tenantId, id);
    const rows = await tx.select().from(communityInvites).where(and(eq(communityInvites.tenantId, tenantId), eq(communityInvites.communityId, id)))
      .orderBy(desc(communityInvites.createdAt)).limit(200);
    const now = Date.now();
    return rows.map((r) => ({ id: r.id, emailHint: r.emailHint, expiresAt: r.expiresAt,
      status: (r.redeemedAt ? "redeemed" : r.declinedAt ? "declined" : r.revokedAt ? "revoked" : r.expiresAt.getTime() <= now ? "expired" : "pending") as InviteStatus }));
  });
}

export async function revokeInvite(db: Database, userId: string, workspace: string, communityId: string, inviteId: string, raw: unknown) {
  z.object({}).strict().parse(raw);
  const id = z.uuid().parse(communityId), invite = z.uuid().parse(inviteId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const [row] = await tx.update(communityInvites).set({ revokedAt: new Date() }).where(and(eq(communityInvites.tenantId, tenantId), eq(communityInvites.communityId, id),
      eq(communityInvites.id, invite), isNull(communityInvites.redeemedAt), isNull(communityInvites.revokedAt))).returning();
    if (!row) throw new AccessError(404, message("Errors.inviteInvalid"));
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.invite_revoke", targetId: id, metadata: { inviteId: invite } });
  });
}

const archiveInput = z.object({ archived: z.boolean() }).strict();
/**
 * Archive or bring back, ministry owners only. Archived: members still read, nothing new is written and nobody joins (database triggers), and it is
 * hidden from outside, so it leaves Discover and its public page; bringing it back restores the visibility it had. Nothing is deleted.
 */
export async function archiveCommunity(db: Database, userId: string, workspace: string, communityId: string, raw: unknown) {
  const { archived } = archiveInput.parse(raw), id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId, role) => {
    if (role !== "owner") throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    const current = await ownCommunity(tx, tenantId, id);
    if ((current.archivedAt !== null) === archived) return current;
    if (archived && current.status !== "published") throw new AccessError(409, message("Errors.communityNotReady"));
    // Bringing one back counts again, so it needs room like a new one.
    if (!archived) await checkCapacity(tx, tenantId, "communities", 1);
    const [row] = await tx.update(communities).set({ ...(archived ? { archivedAt: new Date(), archivedVisibility: current.visibility, visibility: "hidden" }
      : { archivedAt: null, archivedVisibility: null, visibility: current.archivedVisibility ?? current.visibility }), version: current.version + 1, updatedAt: new Date() })
      .where(and(eq(communities.tenantId, tenantId), eq(communities.id, id))).returning(communityColumns);
    await syncListing(tx, tenantId, id);
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: archived ? "community.archive" : "community.restore", targetId: id });
    return row;
  });
}

// PR 4b: forum categories (owner setup, editor Channels step). Staff path; at most 30; one must remain.
const moveInput = z.object({ direction: z.enum(["up", "down"]) }).strict();

export function listCategories(db: Database, userId: string, workspace: string, communityId: string) {
  const id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:read", async (tx, tenantId) => {
    await ownCommunity(tx, tenantId, id);
    return tx.select({ id: communityCategories.id, name: communityCategories.name, emoji: communityCategories.emoji, hostsOnly: communityCategories.hostsOnly,
      posts: sql<number>`(select count(*)::int from community_posts p where p.category_id = ${communityCategories.id} and p.removed_at is null)` })
      .from(communityCategories).where(and(eq(communityCategories.tenantId, tenantId), eq(communityCategories.communityId, id)))
      .orderBy(asc(communityCategories.position), asc(communityCategories.createdAt));
  });
}

export async function createCategory(db: Database, userId: string, workspace: string, communityId: string, raw: unknown) {
  const input = categoryInput.parse(raw), id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    await ownCommunity(tx, tenantId, id);
    const [{ n, last }] = await tx.select({ n: sql<number>`count(*)::int`, last: sql<number>`coalesce(max(${communityCategories.position}), -1)::int` })
      .from(communityCategories).where(and(eq(communityCategories.tenantId, tenantId), eq(communityCategories.communityId, id)));
    if (n >= forumLimits.categories) throw new AccessError(409, message("Errors.categoryLimit"));
    const [row] = await tx.insert(communityCategories).values({ tenantId, communityId: id, name: input.name, emoji: input.emoji || null, hostsOnly: input.hostsOnly, position: last + 1 }).returning();
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.category_create", targetId: id, metadata: { categoryId: row.id } });
    return row;
  });
}

async function ownCategory(tx: Transaction, tenantId: string, communityId: string, categoryId: string) {
  const [row] = await tx.select().from(communityCategories).where(and(eq(communityCategories.tenantId, tenantId), eq(communityCategories.communityId, communityId),
    eq(communityCategories.id, z.uuid().parse(categoryId)))).for("update");
  if (!row) throw new AccessError(404, message("Errors.communityNotFound"));
  return row;
}

export async function updateCategory(db: Database, userId: string, workspace: string, communityId: string, categoryId: string, raw: unknown) {
  const input = categoryInput.parse(raw), id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const category = await ownCategory(tx, tenantId, id, categoryId);
    const [row] = await tx.update(communityCategories).set({ name: input.name, emoji: input.emoji || null, hostsOnly: input.hostsOnly })
      .where(eq(communityCategories.id, category.id)).returning();
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.category_update", targetId: id, metadata: { categoryId: category.id } });
    return row;
  });
}

export async function moveCategory(db: Database, userId: string, workspace: string, communityId: string, categoryId: string, raw: unknown) {
  const { direction } = moveInput.parse(raw), id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    await ownCategory(tx, tenantId, id, categoryId);
    const all = await tx.select({ id: communityCategories.id }).from(communityCategories)
      .where(and(eq(communityCategories.tenantId, tenantId), eq(communityCategories.communityId, id)))
      .orderBy(asc(communityCategories.position), asc(communityCategories.createdAt)).for("update");
    const order = all.map((c) => c.id), index = order.indexOf(categoryId), target = index + (direction === "up" ? -1 : 1);
    if (target < 0 || target >= order.length) return { moved: false };
    [order[index], order[target]] = [order[target], order[index]];
    for (const [position, categoryIdAt] of order.entries()) await tx.update(communityCategories).set({ position }).where(eq(communityCategories.id, categoryIdAt));
    return { moved: true };
  });
}

export async function deleteCategory(db: Database, userId: string, workspace: string, communityId: string, categoryId: string) {
  const id = z.uuid().parse(communityId);
  return withTenant(db, userId, z.uuid().parse(workspace), "communities:manage", async (tx, tenantId) => {
    const category = await ownCategory(tx, tenantId, id, categoryId);
    const [{ posts }] = await tx.select({ posts: sql<number>`count(*)::int` }).from(communityPosts).where(eq(communityPosts.categoryId, category.id));
    if (posts > 0) throw new AccessError(409, message("Errors.categoryNotEmpty"));
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(communityCategories)
      .where(and(eq(communityCategories.tenantId, tenantId), eq(communityCategories.communityId, id)));
    if (n <= 1) throw new AccessError(409, message("Errors.categoryLast"));
    await tx.delete(communityCategories).where(eq(communityCategories.id, category.id));
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "community.category_delete", targetId: id, metadata: { categoryId: category.id } });
  });
}
