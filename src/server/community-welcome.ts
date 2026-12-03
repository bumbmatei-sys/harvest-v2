import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { forumContext } from "./community-forum";
import { communityShelf, type ShelfItem } from "./community-shelf";
import { eventsEnabled } from "./events";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { withUser } from "./tenancy";
import { workerSettings } from "./worker-settings";

export type WelcomeEvent = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; location: string | null };
export type CommunityWelcome = {
  slug: string; name: string; message: string | null; introCategoryId: string | null; dismissed: boolean; rules: string[];
  starterCourse: ShelfItem | null; upcomingEvents: WelcomeEvent[];
};

const eventLimit = 3;

/**
 * HC-12 (Harvest Connect PRD J5, Communities PRD 6.3 member onboarding): what a new member sees first in a community they chose to join.
 * Built only from the community's own canonical reads, each under the member's own access: the welcome card and rules (forum context,
 * active membership), the starter course (the course the hosts marked Featured in the Classroom; null when there is none, the catalogue is
 * off or the course is no longer published), and the next few published events linked to this community that the member is admitted to (public.community_welcome_events, migration 0172;
 * the Events tab's list spans the whole ministry, so it is not used here). Nothing is written: reading
 * the welcome never enrols anyone in the course (enrolment stays the learner's explicit choice) and records nothing about faith or conversion.
 * Nothing from a Connect response, consent or receipt is read or returned. Null when the caller is not an active member (callers answer 404).
 */
export async function communityWelcome(db: Database, userId: string, slug: string, now = Date.now()): Promise<CommunityWelcome | null> {
  const context = await forumContext(db, userId, slug);
  if (!context) return null;
  const features = workerSettings.getStore()?.features;
  const shelf = freeCatalogEnabled(features) ? await communityShelf(db, userId, slug, "course") : null;
  const starterCourse = shelf?.items.find((item) => item.featured && item.kind === "course") ?? null;
  const upcomingEvents = eventsEnabled(features) ? await withUser(db, userId, async (tx) =>
    (await tx.execute<{ events: WelcomeEvent[] | null }>(sql`select public.community_welcome_events(${context.tenantId}::uuid, ${context.id}::uuid,
      ${new Date(now).toISOString()}::timestamptz, ${eventLimit}::integer) as events`)).rows[0]?.events ?? []) : [];
  return { slug: context.slug, name: context.name, message: context.welcome.message, introCategoryId: context.welcome.introCategoryId,
    dismissed: context.welcome.dismissed, rules: context.rulesList, starterCourse, upcomingEvents };
}
