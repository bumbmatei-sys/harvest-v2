import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { liveCommentsModes, liveStates, parseLiveVideoUrl } from "../lib/community-live";
import { timeZoneOrDefault } from "../lib/time-zone";
import { message } from "../i18n/messages";
import { communitySlug } from "./communities";
import { communityRoute } from "./community-route";
import { communityLiveEnabled } from "./community-live-mode";
import { requireDocsEnabled } from "./docs-access";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

export type LiveEventRecord = {
  id: string; community_id: string; title: string; provider_video_id: string;
  scheduled_start: string; scheduled_end: string | null; state: typeof liveStates[number];
  comments_mode: typeof liveCommentsModes[number]; started_at: string | null; ended_at: string | null;
  donation_link?: string; cover_file_id: string | null; prayers_enabled: boolean; reminder_minutes: number | null;
  version: number; created_at: string; updated_at: string; public_page: boolean;
};

export { communityLiveEnabled };
function enabled() { if (!communityLiveEnabled()) throw new AccessError(404, message("Errors.communityNotFound")); }
export const liveEventInput = z.object({
  title: z.string().trim().min(1).max(120),
  videoUrl: z.string().max(2048).refine((s) => parseLiveVideoUrl(s) !== null),
  scheduledStart: z.iso.datetime({ offset: true }), scheduledEnd: z.iso.datetime({ offset: true }).nullable().default(null),
  state: z.enum(liveStates).default("draft"), commentsMode: z.enum(liveCommentsModes).default("held"),
  version: z.number().int().min(0),
  notesDocId: z.uuid().nullable().optional(),
  // "Show on your public page" (0389), sent only when changed.
  publicPage: z.boolean().optional(),
  // The set-up screen's own settings (0327), saved in the same transaction when sent.
  options: z.strictObject({ coverFileId: z.uuid().nullable(), prayersEnabled: z.boolean(), reminderMinutes: z.union([z.literal(15), z.literal(60), z.literal(1440)]).nullable() }).optional(),
}).strict().refine((v) => !v.scheduledEnd || new Date(v.scheduledEnd) > new Date(v.scheduledStart));
function dbCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } }; return e?.cause?.code ?? e?.code;
}
/** Full replacement with version; create uses version 0, schedule/end/replay use the same guarded transition. */
export async function saveLiveEvent(db: Database, userId: string, slug: string, eventId: string | null, raw: unknown) {
  enabled(); const input = liveEventInput.parse(raw), id = eventId === null ? null : z.uuid().parse(eventId);
  try {
    return await withUser(db, userId, async (tx) => {
      const parsed = communitySlug.parse(slug);
      const { rows: [{ event }] } = await tx.execute<{ event: LiveEventRecord }>(sql`select public.community_live_save(
        ${parsed},${id}::uuid,${input.version}::integer,${input.title},${parseLiveVideoUrl(input.videoUrl)},
        ${input.scheduledStart}::timestamptz,${input.scheduledEnd}::timestamptz,${input.state},${input.commentsMode}) as event`);
      if (input.notesDocId !== undefined) {
        requireDocsEnabled();
        await liveNotesTx(tx, parsed, event.id, "select", input.notesDocId);
        // No document means members read nothing: the published copy goes with it.
        if (input.notesDocId === null) await liveNotesTx(tx, parsed, event.id, "unpublish", null);
      }
      if (input.publicPage !== undefined) {
        await tx.execute(sql`select public.community_live_public_set(${parsed},${event.id}::uuid,${input.publicPage})`);
        event.public_page = input.publicPage;
      }
      if (input.options) {
        const { rows: [{ saved }] } = await tx.execute<{ saved: LiveEventRecord }>(sql`select public.community_live_options(
          ${parsed},${event.id}::uuid,${input.options.coverFileId}::uuid,${input.options.prayersEnabled},${input.options.reminderMinutes}::integer) as saved`);
        return saved;
      }
      return event;
    });
  } catch (e) {
    const code = dbCode(e);
    if (code === "40001") throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    if (code === "42501" || code === "P0002") throw new AccessError(404, message("Errors.communityNotFound"));
    if (code === "22023") throw new AccessError(400, message("Errors.thisRecordChangedReloadAndTryAgain"));
    throw e;
  }
}
export function listLiveEvents(db: Database, userId: string, slug: string, eventId?: string) {
  enabled(); const parsedSlug = communitySlug.parse(slug), id = eventId ? z.uuid().parse(eventId) : undefined;
  return withUser(db, userId, async (tx) => {
    const rows = (await tx.execute<{ events: LiveEventRecord[] }>(sql`select public.community_live_list(${parsedSlug},${id ?? null}::uuid) as events`)).rows[0].events;
    if (id && !rows.length) throw new AccessError(404,message("Errors.communityNotFound"));
    return rows;
  });
}
/** Whether the community has a public page a stream can be shown with (published, not hidden, so not archived, and not paused). */
export async function liveCommunityIsPublic(db: Database, slug: string): Promise<boolean> {
  enabled(); const parsed = communitySlug.parse(slug);
  return db.transaction(async (tx) => (await tx.execute<{ open: boolean }>(sql`select public.community_public(${parsed}, null) is not null as open`)).rows[0].open);
}
/** The ministry's time zone for the community's livestream screens (UTC when the person may not see them). */
export function liveTimeZone(db: Database, userId: string, slug: string) {
  enabled(); const parsed = communitySlug.parse(slug);
  return withUser(db, userId, async (tx) => timeZoneOrDefault((await tx.execute<{ zone: string | null }>(sql`select public.community_live_zone(${parsed}) as zone`)).rows[0].zone));
}
/** A short-lived address for a livestream's cover, for whoever may see that stream; null when it has none. */
export function liveCoverFile(db: Database, userId: string, slug: string, eventId: string) {
  enabled(); const parsed = communitySlug.parse(slug), id = z.uuid().parse(eventId);
  return withUser(db, userId, async (tx) => (await tx.execute<{ file: { key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" } | null }>(
    sql`select public.community_live_cover(${parsed}, ${id}::uuid) as file`)).rows[0].file);
}
/** Ends a stream past its limit. There is no scheduler: every list read calls this first. */
export function autoCloseLiveEvents(db: Database, userId: string, slug: string) {
  enabled(); return withUser(db,userId,async (tx) => (await tx.execute<{ closed: number }>(sql`select public.community_live_auto_close(${communitySlug.parse(slug)}) as closed`)).rows[0].closed);
}

/** Refresh an active member's presence. The database handles concurrent heartbeats. */
export async function recordLiveHeartbeat(db: Database, userId: string, slug: string, eventId: string) {
  enabled();
  const parsed = communitySlug.parse(slug), id = z.uuid().parse(eventId);
  const { rows: [{ recorded }] } = await withUser(db, userId, (tx) => tx.execute<{ recorded: boolean | null }>(
    sql`select public.community_live_heartbeat(${parsed}, ${id}::uuid) as recorded`));
  if (recorded === null) throw new AccessError(404, message("Errors.communityNotFound"));
  return { recorded };
}

/** Gate before authentication and DB creation, including when the existing Communities flag is enabled. */
export function communityLiveRoute<P>(run: Parameters<typeof communityRoute<P>>[0], options: { write: boolean; maxJsonBytes?: number }) {
  const route = communityRoute(run,options);
  return (request: Request, context: { params: Promise<P> }) => communityLiveEnabled() ? route(request,context) : Promise.resolve(new Response(null,{ status:404 }));
}

async function liveNotesTx(tx: Transaction, slug: string, eventId: string,
  action: "select" | "config" | "publish" | "unpublish" | "read", docId: string | null = null, page: number | null = null) {
  const { rows: [{ result }] } = await tx.execute<{ result: Record<string, unknown> | null }>(sql`
    select public.community_live_notes_operate(${slug},${eventId}::uuid,${action},${docId}::uuid,${page}::integer) as result`);
  if (!result) throw new AccessError(404, message("Errors.communityNotFound"));
  return result;
}

const notesPage = z.coerce.number().int().min(1).max(100_000).nullable();
/** Members get the page index plus one page (the first, or `page`), so each read is bounded by the per-page limit. */
export function readLiveNotes(db: Database, user: string, slug: string, eventId: string, staff = false, page: unknown = null) {
  enabled();
  requireDocsEnabled();
  const pageId = staff ? null : notesPage.parse(page);
  return withUser(db, user, (tx) => liveNotesTx(tx, communitySlug.parse(slug), z.uuid().parse(eventId), staff ? "config" : "read", null, pageId));
}
/** Weak validator for a member notes read: unchanged until the notes are republished. */
export function liveNotesEtag(result: Record<string, unknown>) {
  const page = result.page as { id?: unknown } | null | undefined;
  return `W/"${String(result.publishedAt)}:${String(page?.id ?? "")}"`;
}

export function publishLiveNotes(db: Database, user: string, slug: string, eventId: string, raw: unknown) {
  enabled();
  requireDocsEnabled();
  const input = z.strictObject({ action: z.enum(["publish", "unpublish"]) }).parse(raw);
  return withUser(db, user, (tx) => liveNotesTx(tx, communitySlug.parse(slug), z.uuid().parse(eventId), input.action));
}
