import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { userProfiles, users } from "../db/schema";
import { lockAccount, requireAccount } from "./account-lock";
import { preferredLanguages } from "../i18n/locale";
import { message } from "../i18n/messages";
import { isValidTimeZone } from "../lib/time-zone";
import { mergeSave } from "./changed-meanwhile";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

export type OnboardingStatus = "pending" | "completed" | "skipped";
export type AccountProfile = { email: string; name: string; locale: string | null; cityRegion: string | null; country: string | null; image: string | null; bio: string | null; timeZone: string | null; onboarding: OnboardingStatus };

const bounded = (max: number) => z.string().trim().min(1).max(max);
const startInput = z.object({ name: z.string(), locale: z.string().nullable(), cityRegion: z.string().nullable(), bio: z.string().nullable(), country: z.string().nullable(), timeZone: z.string().nullable() }).partial().strict();
export const accountProfileInput = z.object({
  name: bounded(100),
  /** Left out keeps the stored language. */
  locale: z.enum(preferredLanguages).nullable().optional(),
  cityRegion: bounded(200).nullable(),
  bio: bounded(500).nullish(),
  country: bounded(100).nullish(),
  timeZone: bounded(64).refine(isValidTimeZone).nullish(),
  /** What the screen started from: a field it did not change keeps what is stored now (another device may have saved since). */
  was: startInput.optional(),
  /** What this screen's earlier saves hold that got no answer: still on their way, or their answer was lost. Each may or may not have been stored. */
  pending: startInput.array().max(20).optional(),
}).strict();

export const statusOf = (completedAt: Date | null, skippedAt: Date | null): OnboardingStatus =>
  completedAt ? "completed" : skippedAt ? "skipped" : "pending";

const editable = ({ name, locale, cityRegion, country, bio, timeZone }: AccountProfile) => ({ name, locale, cityRegion, country, bio, timeZone });

async function read(tx: Transaction, userId: string): Promise<AccountProfile> {
  const [row] = await tx.select({
    email: users.email, name: users.name, locale: users.locale, image: users.image, cityRegion: userProfiles.cityRegion,
    bio: userProfiles.bio, country: userProfiles.country, timeZone: userProfiles.timeZone,
    completedAt: userProfiles.onboardingCompletedAt, skippedAt: userProfiles.onboardingSkippedAt,
  }).from(users).leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(users.id, userId));
  if (!row) throw new AccessError(404, message("Errors.accountNotFound"));
  return { email: row.email, name: row.name, locale: row.locale, cityRegion: row.cityRegion ?? null, country: row.country ?? null, image: row.image ?? null, bio: row.bio, timeZone: row.timeZone, onboarding: statusOf(row.completedAt ?? null, row.skippedAt ?? null) };
}

/** The first run is the one that turns a pending account into a finished or skipped one; only then does the Home get "First steps". */
const startsFirstSteps = sql`case when ${userProfiles.onboardingCompletedAt} is null and ${userProfiles.onboardingSkippedAt} is null then 'shown' else ${userProfiles.firstSteps} end`;

async function write(tx: Transaction, userId: string, raw: unknown, complete: boolean) {
  const { was, pending, ...sent } = accountProfileInput.parse(raw), now = new Date();
  // Writes the account row, so it takes it in the email change's own strength from the start (two shared locks would deadlock).
  await lockAccount(tx, userId);
  let input = sent;
  if (was) {
    const stored = editable(await read(tx, userId)), start: Record<string, unknown> = { ...was };
    // What the person's own earlier save stored is not somebody else's change.
    for (const earlier of pending ?? []) for (const [key, value] of Object.entries(earlier)) if (stored[key as keyof typeof stored] === value) start[key] = value;
    input = mergeSave<typeof sent>(start as Partial<typeof sent>, sent, stored as typeof sent);
  }
  await tx.update(users).set({ name: input.name, locale: input.locale, updatedAt: now }).where(eq(users.id, userId));
  // The first run never empties a town the person already saved: an empty box there means "not given".
  const fields = { cityRegion: complete ? input.cityRegion ?? undefined : input.cityRegion, updatedAt: now, bio: input.bio, country: input.country, timeZone: input.timeZone,
    ...(complete ? { onboardingCompletedAt: now } : {}) };
  await tx.insert(userProfiles).values({ userId, ...fields, ...(complete ? { firstSteps: "shown" as const } : {}) })
    .onConflictDoUpdate({ target: userProfiles.userId, set: { ...fields, ...(complete ? { firstSteps: startsFirstSteps } : {}) } });
}

export function getAccountProfile(db: Database, userId: string) {
  return withUser(db, userId, (tx) => read(tx, userId));
}
export function saveOnboarding(db: Database, userId: string, raw: unknown) {
  return withUser(db, userId, async (tx) => { await write(tx, userId, raw, true); return read(tx, userId); });
}
export function updateAccountProfile(db: Database, userId: string, raw: unknown) {
  return withUser(db, userId, async (tx) => { await write(tx, userId, raw, false); return read(tx, userId); });
}
export function skipOnboarding(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    const now = new Date();
    await tx.insert(userProfiles).values({ userId, onboardingSkippedAt: now, firstSteps: "shown", updatedAt: now })
      .onConflictDoUpdate({ target: userProfiles.userId, set: { onboardingSkippedAt: sql`coalesce(${userProfiles.onboardingSkippedAt}, ${now})`, firstSteps: startsFirstSteps, updatedAt: now } });
    return read(tx, userId);
  });
}
