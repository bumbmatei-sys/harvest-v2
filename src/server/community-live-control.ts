import { stagingScreens } from "./staging-screens";
import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import type { LiveState } from "../lib/community-live";
import { communitySlug } from "./communities";
import { listLiveEvents, saveLiveEvent } from "./community-live";
import { communityLiveCommentsEnabled, communityLiveCommentsRoute, moderateLiveComment, type LiveComment } from "./community-live-comments";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

const transitions = {
  start: { from: ["scheduled"], to: "live" },
  end: { from: ["live", "replay"], to: "ended" },
  replay: { from: ["ended"], to: "replay" },
} as const satisfies Record<string, { from: readonly LiveState[]; to: LiveState }>;
const actionInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("event"), action: z.enum(["start", "end", "replay"]), version: z.int().min(1).max(2_147_483_647) }),
  z.strictObject({ kind: z.literal("comment"), commentId: z.uuid(), decision: z.unknown() }),
]);
const notFound = () => new AccessError(404, message("Errors.communityNotFound"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));

export type LiveControlEvent = {
  id: string; title: string; state: LiveState; version: number; scheduledStart: string; scheduledEnd: string | null;
  startedAt: string | null; endedAt: string | null; commentsMode: "open" | "held" | "off"; autoCloseDue: boolean; viewerCount?: number;
};
type LiveReportSummary = { commentId: string; rev: string; state: "visible" | "held" | "hidden"; count: number; reasons: string[]; firstReportedAt: string };
type LiveControlRoom = {
  communityId: string; canManage: boolean; activeEvent: LiveControlEvent | null; selectedEvent: LiveControlEvent | null;
  schedule: LiveControlEvent[]; queues: { prayerCount: number; heldCount: number; reportedCommentCount: number; held: LiveComment[]; reports: LiveReportSummary[] };
};

export function communityLiveControlEnabled(env: Record<string, string | undefined> = process.env) {
  return communityLiveCommentsEnabled(env) && (stagingScreens(env) || env.HARVEST_COMMUNITY_LIVE_CONTROL_ROOM === "enabled");
}

export async function getLiveControlRoom(db: Database, user: string, slug: string, eventId?: string) {
  if (!communityLiveControlEnabled()) throw notFound();
  const parsed = communitySlug.parse(slug), id = eventId === undefined ? null : z.uuid().parse(eventId);
  const { rows: [{ result }] } = await withUser(db, user, (tx) => tx.execute<{ result: LiveControlRoom | null }>(
    sql`select public.community_live_control_room(${parsed},${id}::uuid) as result`));
  if (!result) throw notFound();
  return result;
}

export async function actInLiveControlRoom(db: Database, user: string, slug: string, eventId: string, raw: unknown) {
  if (!communityLiveControlEnabled()) throw notFound();
  const input = actionInput.parse(raw);
  if (input.kind === "comment") {
    const result = await moderateLiveComment(db, user, slug, eventId, input.commentId, input.decision);
    return { kind: input.kind, ...result };
  }
  return db.transaction(async (tx) => {
    const scoped = tx as unknown as Database;
    const room = await getLiveControlRoom(scoped, user, slug, eventId);
    if (!room.canManage) throw notFound();
    const [event] = await listLiveEvents(scoped, user, slug, eventId);
    if (!event) throw notFound();
    const transition = transitions[input.action];
    const from: readonly LiveState[] = transition.from;
    if (event.version !== input.version || !from.includes(event.state)) throw conflict();
    // L1 verifies the role and version again under the event lock, with the audit in the same transaction.
    const updated = await saveLiveEvent(scoped, user, slug, eventId, {
      title: event.title, videoUrl: `https://youtu.be/${event.provider_video_id}`, scheduledStart: event.scheduled_start,
      scheduledEnd: event.scheduled_end, commentsMode: event.comments_mode, state: transition.to, version: input.version,
    });
    return { kind: input.kind, event: {
      id: updated.id, title: updated.title, state: updated.state, version: updated.version, scheduledStart: updated.scheduled_start,
      scheduledEnd: updated.scheduled_end, startedAt: updated.started_at, endedAt: updated.ended_at, commentsMode: updated.comments_mode, autoCloseDue: false,
    } satisfies LiveControlEvent };
  });
}

export function communityLiveControlRoute<P>(run: Parameters<typeof communityLiveCommentsRoute<P>>[0], write = false) {
  const route = communityLiveCommentsRoute<P>(run, write);
  return (request: Request, context: { params: Promise<P> }) => communityLiveControlEnabled()
    ? route(request, context) : Promise.resolve(new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }));
}
