import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { userProfiles } from "../db/schema";
import { addSteps } from "./steps-done";
import { requireAccount } from "./account-lock";
import { withUser } from "./tenancy";

export const personalStepIds = { first: ["plan", "church", "community"], next: ["verse", "note", "event"] } as const;
export type PersonalStepId = typeof personalStepIds.first[number] | typeof personalStepIds.next[number];

/**
 * The personal Home's "First steps": null for accounts from before the card, when hidden and when every step is done. The ticks are one query over the
 * person's own records; what was once seen done is kept (`stepsDone`).
 */
export function personalFirstSteps(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => {
    const [profile] = await tx.select({ state: userProfiles.firstSteps, city: userProfiles.cityRegion, next: userProfiles.nextSteps, seen: userProfiles.stepsDone }).from(userProfiles).where(eq(userProfiles.userId, userId));
    if (profile?.state !== "shown") return null;
    const [done] = (await tx.execute<Record<Exclude<PersonalStepId, "event">, boolean>>(sql`select
      exists (select 1 from personal_reading_plans where user_id = ${userId}) as "plan",
      (exists (select 1 from home_churches where user_id = ${userId}) or exists (select 1 from church_follows where user_id = ${userId})) as "church",
      exists (select 1 from community_memberships where user_id = ${userId} and status = 'active') as "community",
      exists (select 1 from personal_bible_saved where user_id = ${userId}) as "verse",
      exists (select 1 from personal_notes where user_id = ${userId}) as "note"`)).rows;
    return { city: profile.city, next: profile.next, seen: profile.seen ?? [], done: done! };
  }).then(async (read) => {
    if (!read) return null;
    // The person's own answers to events are read through their own definer, in a transaction of its own.
    const event = await withUser(db, userId, async (tx) => (await tx.execute<{ going: boolean }>(sql`select exists (
      select 1 from jsonb_array_elements(public.my_events()) answer where answer->>'rsvp' = 'going') as "going"`)).rows[0]!.going);
    // Once done, always done: a saved verse or a note removed later never unticks its step.
    const done: Record<string, boolean> = { ...read.done, event }, kept = new Set(read.seen);
    const fresh = Object.keys(done).filter((id) => done[id] && !kept.has(id));
    for (const id of kept) done[id] = true;
    if (fresh.length) await withUser(db, userId, async (tx) => {
      await requireAccount(tx, userId);
      await tx.update(userProfiles).set({ stepsDone: addSteps(userProfiles.stepsDone, fresh) }).where(eq(userProfiles.userId, userId));
    });
    return { city: read.city, next: read.next, done: done as Record<PersonalStepId, boolean> };
  });
}

/** Fixes the second list, "Next steps", the first time the first one is done: it appears once. */
export function startPersonalNextSteps(db: Database, userId: string, steps: PersonalStepId[]) {
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    await tx.update(userProfiles).set({ nextSteps: steps, updatedAt: new Date() }).where(sql`${userProfiles.userId} = ${userId} and ${userProfiles.nextSteps} is null`);
  });
}

/** Whether this person gets First steps at all (hidden or finished too): it is their first day, so the older welcome card is never theirs. */
export function hasPersonalFirstSteps(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => {
    const [row] = await tx.select({ state: userProfiles.firstSteps }).from(userProfiles).where(eq(userProfiles.userId, userId));
    return Boolean(row?.state);
  });
}

export function personalFirstStepsHidden(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => {
    const [row] = await tx.select({ state: userProfiles.firstSteps }).from(userProfiles).where(eq(userProfiles.userId, userId));
    return row?.state === "hidden";
  });
}

/** Hides the card or brings it back; an account from before the card stays without it. */
export function setPersonalFirstStepsHidden(db: Database, userId: string, raw: unknown) {
  const { hidden } = z.strictObject({ hidden: z.boolean() }).parse(raw);
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    await tx.update(userProfiles).set({ firstSteps: hidden ? "hidden" : "shown", updatedAt: new Date() })
      .where(sql`${userProfiles.userId} = ${userId} and ${userProfiles.firstSteps} is not null`);
    return { hidden };
  });
}
