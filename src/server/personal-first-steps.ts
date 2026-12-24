import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { userProfiles } from "../db/schema";
import { requireAccount } from "./account-lock";
import { withUser } from "./tenancy";

export type PersonalStepId = "plan" | "church" | "community";

/**
 * The personal Home's "First steps": null for accounts from before the card, when hidden and when every step is done. The ticks are one query over the
 * person's own records; nothing about them is stored.
 */
export function personalFirstSteps(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => {
    const [profile] = await tx.select({ state: userProfiles.firstSteps, city: userProfiles.cityRegion }).from(userProfiles).where(eq(userProfiles.userId, userId));
    if (profile?.state !== "shown") return null;
    const [done] = (await tx.execute<Record<PersonalStepId, boolean>>(sql`select
      exists (select 1 from personal_reading_plans where user_id = ${userId}) as "plan",
      (exists (select 1 from home_churches where user_id = ${userId}) or exists (select 1 from church_follows where user_id = ${userId})) as "church",
      exists (select 1 from community_memberships where user_id = ${userId} and status = 'active') as "community"`)).rows;
    return { city: profile.city, done: done! };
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
