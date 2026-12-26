import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { safeHttpsUrl } from "../lib/link-in-bio";
import { communitySlug } from "./communities";
import { communitiesEnabled } from "./communities-mode";
import { AccessError } from "./permissions";
import { mergeSave } from "./changed-meanwhile";
import { withUser } from "./tenancy";

const replay = z.strictObject({
  url: z.string().max(2048).refine((value) => value.startsWith("https://") && !value.includes("\\")
    && value === value.trim() && safeHttpsUrl(value) !== null),
  recap: z.string().max(4000).trim().refine((value) => value.isWellFormed() && [...value].length >= 1
    && [...value].length <= 1000 && [...value].every((char) => {
      const code = char.charCodeAt(0);
      return char === "\n" || char === "\r" || char === "\t" || code >= 32 && (code < 127 || code > 159);
    })),
});
const replayUpdate = z.strictObject({ replay: replay.nullable(), was: replay.nullable().optional() });
type Replay = z.infer<typeof replay>;

async function operate<T>(db: Database, user: string, slug: string, action: string, eventId: string | null = null, value: Replay | null = null) {
  if (!communitiesEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  const parsed = communitySlug.parse(slug), event = eventId === null ? null : z.uuid().parse(eventId);
  const { rows: [{ result }] } = await withUser(db, user, (tx) =>
    tx.execute<{ result: T | null }>(sql`select public.community_extras_operate(
      ${parsed},${action},${event}::uuid,${value?.url ?? null},${value?.recap ?? null}) as result`));
  if (result === null) throw new AccessError(404, message("Errors.communityNotFound"));
  return result;
}
export function communityPresence(db: Database, user: string, slug: string, heartbeat: boolean) {
  return operate<{ count: number | null; few: boolean }>(db, user, slug, heartbeat ? "heartbeat" : "presence");
}
export function ownJoinAnswers(db: Database, user: string, slug: string) {
  return operate<{ answers: Record<string, string | string[]> }>(db, user, slug, "answers");
}
export function communityReplay(db: Database, user: string, slug: string, eventId: string, write?: { body: unknown }) {
  if (!write) return operate<{ replay: Replay | null }>(db, user, slug, "read_replay", eventId);
  const input = replayUpdate.parse(write.body);
  if (input.was === undefined) return operate<{ replay: Replay | null }>(db, user, slug, "save_replay", eventId, input.replay);
  // Read and write under one lock, so two hosts saving at once cannot both read the same "stored".
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`replay:${slug}:${eventId}`}, 0))`);
    const inner = tx as unknown as Database;
    const stored = (await operate<{ replay: Replay | null }>(inner, user, slug, "read_replay", eventId)).replay;
    const now = stored && { url: stored.url, recap: stored.recap };
    // The link and the recap are two fields; adding and removing are the whole replay.
    const merged = input.was && input.replay && now ? mergeSave<Replay>(input.was, input.replay, now)
      : mergeSave<{ replay: Replay | null }>({ replay: input.was }, { replay: input.replay }, { replay: now }).replay;
    return operate<{ replay: Replay | null }>(inner, user, slug, "save_replay", eventId, merged);
  });
}
