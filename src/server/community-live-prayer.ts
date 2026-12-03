import "server-only";

import { z } from "zod";
import { message } from "../i18n/messages";
import { communityCan, type CommunityRole } from "../lib/community-permissions";
import { AccessError } from "./permissions";

const choices = z.strictObject({
  identity: z.enum(["named", "anonymous"]),
  privateReviewConsent: z.literal(true),
  wallOptIn: z.boolean().default(false),
});

export function livePrayerSubmissionChoices(raw: unknown) {
  return { ...choices.parse(raw), state: "new" as const };
}

type Scope = { tenantId: string; communityId: string };
// Facts for this contract come from the verified session, community grant and account records.
export type LivePrayerActor = Scope & { id: string; role: CommunityRole | null; admitted: boolean; erased: boolean };
export type LivePrayerMetadata = Scope & {
  id: string;
  authorId: string;
  authorErased: boolean;
  identity: "named" | "anonymous";
  privateReviewConsent: boolean;
  wallOptIn: boolean;
  state: "new" | "in_prayer" | "published" | "closed" | "deleted";
  submittedAt: number;
  publishedAt: number | null;
  closedAt: number | null;
};

const day = 86_400_000;
export function livePrayerExpiry(request: LivePrayerMetadata) {
  const maximum = request.publishedAt === null ? request.submittedAt + 90 * day : request.publishedAt + 180 * day;
  return request.closedAt === null ? maximum : Math.min(maximum, request.closedAt + 30 * day);
}

function sameScope(actor: LivePrayerActor, request: LivePrayerMetadata) {
  return actor.tenantId === request.tenantId && actor.communityId === request.communityId;
}

function available(request: LivePrayerMetadata, now: number) {
  return request.privateReviewConsent && !request.authorErased && request.state !== "deleted"
    && request.submittedAt <= now && now < livePrayerExpiry(request);
}

function canReview(actor: LivePrayerActor, request: LivePrayerMetadata, now: number) {
  return sameScope(actor, request) && actor.admitted && !actor.erased && actor.role !== null
    && communityCan(actor.role, "community:live:moderate") && available(request, now);
}

export type LivePrayerReadAudit = Scope & { action: "community.live.prayer.review_read"; actorId: string; requestId: string };

/** Review metadata only. An unavailable audit sink must prevent any identifiable response. */
export async function reviewLivePrayerIdentity(actor: LivePrayerActor, request: LivePrayerMetadata, now: number,
  recordAccess: (event: LivePrayerReadAudit) => Promise<void>) {
  if (!canReview(actor, request, now)) return null;
  await recordAccess({ action: "community.live.prayer.review_read", actorId: actor.id, requestId: request.id,
    tenantId: request.tenantId, communityId: request.communityId });
  return { requestId: request.id, authorId: request.authorId, identity: request.identity, state: request.state };
}

export function mayPublishLivePrayer(actor: LivePrayerActor, request: LivePrayerMetadata, now: number) {
  return canReview(actor, request, now) && request.wallOptIn && (request.state === "new" || request.state === "in_prayer");
}

/** Display only a previously authorized wall item's named attribution. No member projection carries an author ID. */
export function projectLivePrayerWall(actor: LivePrayerActor, request: LivePrayerMetadata, now: number, publicName: string | null) {
  if (!sameScope(actor, request) || actor.erased || !actor.admitted || actor.role === null || !communityCan(actor.role, "community:read")
    || !available(request, now) || request.state !== "published" || !request.wallOptIn
    || request.publishedAt === null || request.publishedAt > now) return null;
  return { requestId: request.id, displayName: request.identity === "named" ? publicName : null };
}

/** A verified author may request erasure after leaving a community. Staff access is a separate capability. */
export function mayRequestLivePrayerDeletion(actor: LivePrayerActor, request: LivePrayerMetadata) {
  return sameScope(actor, request) && !actor.erased && !request.authorErased && request.state !== "deleted" && actor.id === request.authorId;
}

/** No environment flag can activate collection while encryption, erasure, retention and review are unavailable. */
export function requireLivePrayerCollection(): never {
  throw new AccessError(404, message("Errors.communityNotFound"));
}
