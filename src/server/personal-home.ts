import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { userProfiles } from "../db/schema";
import { personalAppIds, personalGroupIds, type PersonalAppId, type PersonalGroupId } from "../lib/phone-apps";
import { requireAccount } from "./account-lock";
import { withUser } from "./tenancy";

/**
 * The personal app's Home preferences (founder's navigation reference, 19 Dec 2026): the apps pinned to Home (null = the defaults) and the Home groups the person
 * collapsed. Stored on the person's own profile row (0263), so they follow the person across devices; the person comes from the verified session.
 */
export type PersonalHome = { favorites: PersonalAppId[] | null; collapsedGroups: PersonalGroupId[]; /** The one-time welcome card was closed (0319). */ welcomeClosed: boolean };
const unique = <T,>(values: readonly T[]) => new Set(values).size === values.length;
export const personalHomeInput = z.object({
  favorites: z.array(z.enum(personalAppIds)).max(personalAppIds.length).refine(unique).optional(),
  collapsedGroups: z.array(z.enum(personalGroupIds)).max(personalGroupIds.length).refine(unique).optional(),
  welcomeClosed: z.literal(true).optional(),
}).strict();

export async function getPersonalHome(db: Database, user: string): Promise<PersonalHome> {
  return withUser(db, user, async (tx) => {
    const [row] = await tx.select({ favorites: userProfiles.personalFavorites, collapsedGroups: userProfiles.personalCollapsedGroups, welcomeClosedAt: userProfiles.personalWelcomeClosedAt }).from(userProfiles).where(eq(userProfiles.userId, user));
    return { favorites: (row?.favorites ?? null) as PersonalAppId[] | null, collapsedGroups: (row?.collapsedGroups ?? []) as PersonalGroupId[], welcomeClosed: Boolean(row?.welcomeClosedAt) };
  });
}

/** Saves what is given and keeps what is not (the app grid saves pins, Home saves collapsed groups). */
export async function savePersonalHome(db: Database, user: string, body: unknown): Promise<PersonalHome> {
  const input = personalHomeInput.parse(body);
  return withUser(db, user, async (tx) => {
    await requireAccount(tx, user);
    const set = { ...(input.favorites ? { personalFavorites: input.favorites } : {}), ...(input.collapsedGroups ? { personalCollapsedGroups: input.collapsedGroups } : {}), ...(input.welcomeClosed ? { personalWelcomeClosedAt: new Date() } : {}), updatedAt: new Date() };
    await tx.insert(userProfiles).values({ userId: user, ...set }).onConflictDoUpdate({ target: userProfiles.userId, set });
    const [row] = await tx.select({ favorites: userProfiles.personalFavorites, collapsedGroups: userProfiles.personalCollapsedGroups, welcomeClosedAt: userProfiles.personalWelcomeClosedAt }).from(userProfiles).where(eq(userProfiles.userId, user));
    return { favorites: (row?.favorites ?? null) as PersonalAppId[] | null, collapsedGroups: (row?.collapsedGroups ?? []) as PersonalGroupId[], welcomeClosed: Boolean(row?.welcomeClosedAt) };
  });
}
