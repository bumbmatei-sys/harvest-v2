import { stagingScreens } from "./staging-screens";
import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import type { LiveState } from "../lib/community-live";
import { reportReasons } from "../lib/moderation";
import { communitySlug } from "./communities";
import { communityLiveEnabled } from "./community-live";
import { communityRoute } from "./community-route";
import { AccessError } from "./permissions";
import { rateLimitResponse } from "./request-rate-limit";
import { withUser } from "./tenancy";

const actions = ["approve", "hold", "hide", "delete", "pin", "unpin", "dismiss"] as const;
const revision = z.string().regex(/^(0|[1-9][0-9]{0,18})$/).refine((value) => value.length < 19 || value <= "9223372036854775807");
const body = z.string().max(1200).transform((value) => value.trim()).refine((value) => {
  const characters = [...value];
  return value.isWellFormed() && characters.length >= 1 && characters.length <= 300 && characters.every((char) => {
    const code = char.charCodeAt(0);
    return char === "\n" || char === "\t" || char === "\r" || code >= 32 && (code < 127 || code > 159);
  });
});
const post = z.strictObject({ clientId: z.uuid(), body });
const moderation = z.strictObject({ rev: revision.refine((value) => value !== "0"), action: z.enum(actions) });
const report = z.strictObject({ reason: z.enum(reportReasons) });
const notFound = () => new AccessError(404, message("Errors.communityNotFound"));

type Entry = { id: string; seq: string; rev: string };
export type LiveComment = Entry & ({ state: "removed" } | {
  state: "visible" | "held" | "hidden"; body: string; authorName: string | null; mine: boolean;
  createdAt: string; pinnedAt: string | null; heldReason?: "mode" | "banned_word" | "first_post" | "moderator" | null;
});
export type LiveCommentPage = { eventState: LiveState; cursor: string; comments: LiveComment[]; hasMore: boolean };

export function communityLiveCommentsEnabled(env: Record<string, string | undefined> = process.env) {
  return communityLiveEnabled(env) && env.VERCEL_ENV !== "production" && (stagingScreens(env) || env.HARVEST_COMMUNITY_LIVE_COMMENTS === "enabled");
}

class LiveCommentsRateLimit extends AccessError {
  constructor(readonly retryAfter: number) { super(429, message("Errors.communityWriteLimited")); }
}

async function call<T>(db: Database, user: string, query: SQL) {
  if (!communityLiveCommentsEnabled()) throw notFound();
  const { rows: [{ result }] } = await withUser(db, user, (tx) => tx.execute<{ result: T & { outcome: string; retryAfter?: number } }>(query));
  const { outcome, retryAfter, ...data } = result;
  switch (outcome) {
    case "ok": return data as T;
    case "not_found": throw notFound();
    case "forbidden": throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    case "rate_limited": throw new LiveCommentsRateLimit(retryAfter ?? 60);
    case "conflict":
    case "closed": throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: outcome });
    default: throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  }
}

export function listLiveComments(db: Database, user: string, slug: string, eventId: string, since: unknown = "0", staff = false) {
  return call<LiveCommentPage>(db, user, sql`select public.community_live_comment_poll(${communitySlug.parse(slug)},
    ${z.uuid().parse(eventId)}::uuid,${revision.parse(since)}::bigint,${staff}::boolean) as result`);
}

export function postLiveComment(db: Database, user: string, slug: string, eventId: string, raw: unknown) {
  const input = post.parse(raw);
  return call<{ comment: LiveComment; replayed: boolean }>(db, user, sql`select public.community_live_comment_post(${communitySlug.parse(slug)},
    ${z.uuid().parse(eventId)}::uuid,${input.clientId}::uuid,${input.body}) as result`);
}

export function moderateLiveComment(db: Database, user: string, slug: string, eventId: string, commentId: string, raw: unknown) {
  const input = moderation.parse(raw);
  return call<{ comment: LiveComment }>(db, user, sql`select public.community_live_comment_moderate(${communitySlug.parse(slug)},
    ${z.uuid().parse(eventId)}::uuid,${z.uuid().parse(commentId)}::uuid,${input.rev}::bigint,${input.action}) as result`);
}

export function reportLiveComment(db: Database, user: string, slug: string, eventId: string, commentId: string, raw: unknown) {
  const input = report.parse(raw);
  return call<{ reported: true }>(db, user, sql`select public.community_live_comment_report(${communitySlug.parse(slug)},
    ${z.uuid().parse(eventId)}::uuid,${z.uuid().parse(commentId)}::uuid,${input.reason}) as result`);
}

export function liveCommentCursor(request: Request) {
  const values = new URL(request.url).searchParams.getAll("since");
  if (values.length > 1) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  return values[0] ?? "0";
}

export function communityLiveCommentsRoute<P>(run: Parameters<typeof communityRoute<P>>[0], write = false) {
  const route = communityRoute<P>(async (args) => {
    try { return await run(args); }
    catch (error) {
      if (error instanceof LiveCommentsRateLimit) return rateLimitResponse(error.retryAfter);
      throw error;
    }
  }, { write, maxJsonBytes: 4096 });
  return (request: Request, context: { params: Promise<P> }) => communityLiveCommentsEnabled()
    ? route(request, context) : Promise.resolve(new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }));
}
