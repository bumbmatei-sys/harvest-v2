import "server-only";

import { forumContext } from "./community-forum";
import { onceAsMember } from "./once";
import { randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { communityCan, type CommunityRole } from "../lib/community-permissions";
import { AccessError } from "./permissions";
import { communitySlug } from "./communities";
import { communityLiveEnabled } from "./community-live";
import { communityRoute } from "./community-route";
import { openPrayerEnvelope, sealPrayerEnvelope, type ContactEnvelope } from "./contact-envelope";
import { rateLimitResponse } from "./request-rate-limit";
import { withUser } from "./tenancy";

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

export const LIVE_PRAYER_RETENTION_DAYS = 90;
export function livePrayerExpiry(request: LivePrayerMetadata) {
  return request.submittedAt + LIVE_PRAYER_RETENTION_DAYS * 86_400_000;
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

const prayerBody = z.string().max(4000).trim().refine((body) =>
  body.isWellFormed() && [...body].length >= 1 && [...body].length <= 1000
  && [...body].every((character) => {
    const code = character.charCodeAt(0);
    return character === "\n" || character === "\r" || character === "\t" || code >= 32 && (code < 127 || code > 159);
  }));
const submission = choices.extend({ body: prayerBody });
const decision = z.strictObject({ action: z.enum(["pray", "archive", "publish", "unpublish"]) });
const eventUuid = z.uuid().transform((id) => id.toLowerCase());

function notFound() {
  return new AccessError(404, message("Errors.communityNotFound"));
}
export function livePrayerCollectionEnabled(env: Record<string, string | undefined> = process.env) {
  return (env.NODE_ENV === "development" || env.NODE_ENV === "test") && communityLiveEnabled(env)
    && env.HARVEST_COMMUNITY_LIVE_PRAYER === "enabled";
}

class PrayerWriteLimit extends AccessError {
  constructor() { super(429, message("Errors.communityWriteLimited")); }
}

async function call<T>(db: Database, actor: string, query: SQL) {
  if (!livePrayerCollectionEnabled()) throw notFound();
  const { rows: [{ result }] } = await withUser(db, actor, (tx) =>
    tx.execute<{ result: T & { outcome: string } }>(query));
  return answered<T>(result);
}

function answered<T>(result: { outcome: string }) {
  const { outcome, ...data } = result;
  switch (outcome) {
    case "ok": return data as T;
    case "not_found": throw notFound();
    case "conflict": throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    case "rate_limited": throw new PrayerWriteLimit();
    default: throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  }
}

export async function submitLivePrayer(db: Database, actor: string, slug: string, eventId: string, raw: unknown, key?: unknown) {
  if (!livePrayerCollectionEnabled()) throw notFound();
  const event = eventUuid.parse(eventId), parsedSlug = communitySlug.parse(slug);
  const input = submission.parse(raw), id = randomUUID();
  const envelope = await sealPrayerEnvelope(input.body, event, id);
  const send = sql`select public.community_live_prayer_submit(
    ${parsedSlug},${event}::uuid,${id}::uuid,${input.identity},${input.privateReviewConsent},
    ${input.wallOptIn},${JSON.stringify(envelope)}::jsonb) as result`;
  const member = key ? await forumContext(db, actor, parsedSlug) : null;
  if (!member) return call<{ id: string }>(db, actor, send);
  // Only a hash of the words is kept with the key; the words stay sealed in the request itself.
  return onceAsMember(db, { tenantId: member.tenantId, userId: actor, kind: "community.prayer", key, input: { event, ...input } },
    async (tx) => answered<{ id: string }>((await tx.execute<{ result: { id: string; outcome: string } }>(send)).rows[0].result));
}

type ReviewRow = { id: string; envelope: ContactEnvelope; authorId: string; authorName: string | null; identity: "named" | "anonymous";
  state: "new" | "in_prayer"; wallOptIn: boolean; onWall: boolean; createdAt: string };
type WallRow = { id: string; envelope: ContactEnvelope; displayName: string | null };
export async function listLivePrayers(db: Database, actor: string, slug: string, eventId: string, after: string | null, staff: boolean) {
  const event = eventUuid.parse(eventId);
  const page = await call<{ requests: (ReviewRow | WallRow)[]; nextCursor: string | null }>(db, actor,
    sql`select public.community_live_prayer_read(${communitySlug.parse(slug)},${event}::uuid,
      ${after === null ? null : eventUuid.parse(after)}::uuid,${staff}) as result`);
  // The staff-read audit has committed before the ciphertext is opened.
  const requests = await Promise.all(page.requests.map(async ({ envelope, ...request }) => ({
    ...request, body: prayerBody.parse(await openPrayerEnvelope(envelope, event, request.id)),
  })));
  return { requests, nextCursor: page.nextCursor };
}

export function updateLivePrayer(db: Database, actor: string, slug: string, eventId: string, requestId: string, raw: unknown) {
  const { action } = decision.parse(raw);
  return call<{ id: string; state: "new" | "in_prayer" | "closed"; onWall: boolean }>(db, actor,
    sql`select public.community_live_prayer_decide(${communitySlug.parse(slug)},${eventUuid.parse(eventId)}::uuid,
      ${eventUuid.parse(requestId)}::uuid,${action}) as result`);
}

export function livePrayerRoute<P>(run: Parameters<typeof communityRoute<P>>[0], write = false) {
  const route = communityRoute<P>(async (args) => {
    try { return await run(args); }
    catch (error) {
      if (error instanceof PrayerWriteLimit) return rateLimitResponse(60);
      throw error;
    }
  }, { write, maxJsonBytes: 8192 });
  return (request: Request, context: { params: Promise<P> }) => livePrayerCollectionEnabled()
    ? route(request, context)
    : Promise.resolve(new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }));
}
