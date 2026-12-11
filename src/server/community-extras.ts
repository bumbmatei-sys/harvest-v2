import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { safeHttpsUrl } from "../lib/link-in-bio";
import { communitySlug } from "./communities";
import { communitiesEnabled } from "./communities-mode";
import { AccessError } from "./permissions";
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
const replayUpdate = z.strictObject({ replay: replay.nullable() });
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
  return operate<{ replay: Replay | null }>(db, user, slug, write ? "save_replay" : "read_replay", eventId,
    write ? replayUpdate.parse(write.body).replay : null);
}
