import "server-only";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { churchFollows, personalNotes, personalPins, personalPrayers, personalReminders } from "../db/schema";
import { withUser } from "./tenancy";

/** Counts for a verified session user. The reminder cutoff is the inclusive UTC calendar date. */
export async function getPersonalHomeCounts(db: Database, userId: string, opts?: { now?: Date }) {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new TypeError("userId must be a non-empty string");
  }
  const today = (opts?.now ?? new Date()).toISOString().slice(0, 10);

  return withUser(db, userId, async (tx) => {
    const { rows: [counts] } = await tx.execute<{
      pinsCount: string;
      notesCount: string;
      activePrayersCount: string;
      upcomingRemindersCount: string;
      followedChurchesCount: string;
    }>(sql`
      select
        (select count(*) from ${personalPins}
          where ${eq(personalPins.userId, userId)}) as "pinsCount",
        (select count(*) from ${personalNotes}
          where ${eq(personalNotes.userId, userId)}) as "notesCount",
        (select count(*) from ${personalPrayers}
          where ${and(eq(personalPrayers.userId, userId), isNull(personalPrayers.answeredAt))}) as "activePrayersCount",
        (select count(*) from ${personalReminders}
          where ${and(
            eq(personalReminders.userId, userId),
            isNull(personalReminders.doneAt),
            gte(personalReminders.dueOn, today),
          )}) as "upcomingRemindersCount",
        (select count(*) from ${churchFollows}
          where ${eq(churchFollows.userId, userId)}) as "followedChurchesCount"
    `);

    return {
      pinsCount: Number(counts.pinsCount),
      notesCount: Number(counts.notesCount),
      activePrayersCount: Number(counts.activePrayersCount),
      upcomingRemindersCount: Number(counts.upcomingRemindersCount),
      followedChurchesCount: Number(counts.followedChurchesCount),
    };
  });
}
