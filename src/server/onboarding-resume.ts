import { and, eq, lt, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { onboardingResume } from "../db/schema";
import { RESUME_DAYS, resumeInput, type Resume } from "../lib/onboarding-store";
import { withUser } from "./tenancy";

/** A row older than the limit goes when its person next opens or writes it: there is no daily clean-up. */
const dropOld = (tx: Transaction, userId: string) => tx.delete(onboardingResume).where(and(eq(onboardingResume.userId, userId), lt(onboardingResume.updatedAt, sql`now() - make_interval(days => ${RESUME_DAYS})`)));

export function getResume(db: Database, userId: string): Promise<Resume | null> {
  return withUser(db, userId, async (tx) => {
    await dropOld(tx, userId);
    const [row] = await tx.select().from(onboardingResume).where(eq(onboardingResume.userId, userId));
    return row ? { audience: row.audience, goal: row.goal, ministryName: row.ministryName, step: row.step, wishPlan: row.wishPlan, wishInterval: row.wishInterval } : null;
  });
}

/** Two tabs: the last write wins. */
export function saveResume(db: Database, userId: string, raw: unknown) {
  const input = resumeInput.parse(raw);
  return withUser(db, userId, async (tx) => {
    await dropOld(tx, userId);
    await tx.insert(onboardingResume).values({ userId, ...input }).onConflictDoUpdate({ target: onboardingResume.userId, set: { ...input, updatedAt: sql`now()` } });
    return input;
  });
}

/** "Not now", and the ministry's own creation. */
export function clearResume(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => { await tx.delete(onboardingResume).where(eq(onboardingResume.userId, userId)); });
}
