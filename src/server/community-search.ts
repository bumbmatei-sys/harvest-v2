import { createHmac } from "node:crypto";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { communities, communityMemberships } from "../db/schema";
import { communitiesEnabled } from "./communities-mode";
import { listPosts, memberDirectory } from "./community-forum";
import { chatState } from "./community-chat";
import { communityShelf } from "./community-shelf";
import { publicPath } from "../lib/catalog";
import { chargeRateLimit, rateLimitResponse } from "./request-rate-limit";
import { withUser } from "./tenancy";
import { workerSettings } from "./worker-settings";

/** The community search is a type-ahead: each person may ask 60 times a minute (a hashed key, so no user id is stored). */
export async function limitCommunitySearch(db: Database, user: string) {
  const secret = workerSettings.getStore()?.authSecret ?? process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("COMMUNITY_SEARCH_CONFIGURATION_REQUIRED");
  const key = createHmac("sha256", secret).update(`community-search-rate:${user}`).digest("hex");
  const limit = await chargeRateLimit(db, "community-search:", key, 60, 60_000, Date.now(), Math.random() < 0.02);
  return limit.limited ? rateLimitResponse(limit.retryAfter) : null;
}

/**
 * Phones: search in one community (founder mockup, "Search community"). Everything is filtered from what the member can already read, each list under its
 * own checks: products of the community's shelves, channels the member can read, forum posts by a server-side text filter over every post, events placed in this
 * community (a definer applies the member-read rule, migration 0255) and members from the directory, which leaves out people who are not active members and
 * people whose profile is private or unlisted.
 */
export async function searchCommunity(db: Database, userId: string, slug: string, raw: string) {
  const q = raw.trim().slice(0, 80), needle = q.toLowerCase(), has = (value: string | null | undefined) => (value ?? "").toLowerCase().includes(needle);
  if (q.length < 2) return { products: [], channels: [], posts: [], events: [], members: [] };
  const directory = await memberDirectory(db, userId, slug, { query: q });
  const [courses, downloads, posts, state, events] = await Promise.all([
    communityShelf(db, userId, slug, "course"), communityShelf(db, userId, slug, "download"),
    listPosts(db, userId, slug, { q }).then((r) => r.posts, () => []),
    chatState(db, userId, slug).catch(() => null),
    withUser(db, userId, async (tx) => (await tx.execute<{ v: { id: string; title: string }[] }>(sql`select public.community_search_events(${slug}, ${q}) as v`)).rows[0]?.v ?? []),
  ]);
  return {
    products: [...(courses?.items ?? []), ...(downloads?.items ?? [])].filter((i) => has(i.title) || has(i.summary)).slice(0, 8)
      .map((i) => ({ id: i.id, title: i.title, href: publicPath(i.kind, i.slug), icon: i.kind === "course" ? "course" : "download" })),
    channels: (state && "channels" in state ? state.channels : []).filter((c) => !c.archived && has(c.name)).slice(0, 8).map((c) => ({ id: c.id, name: c.name })),
    posts: posts.slice(0, 8).map((p) => ({ id: p.id, title: p.title })),
    events: events.map((e) => ({ id: e.id, title: e.title })),
    members: directory.members.filter((m) => has(m.name)).slice(0, 8).map((m) => ({ id: m.userId, name: m.name })),
  };
}

/** Open (published, not closed/archived, not paused by Harvest) communities of one ministry that this person may read today. */
const readableOpenWhere = (userId: string, tenantId: string) => and(
  eq(communities.tenantId, tenantId),
  eq(communityMemberships.userId, userId),
  eq(communityMemberships.status, "active"),
  eq(communities.status, "published"),
  isNull(communities.archivedAt),
  sql`not public.community_harvest_hidden(${communities.id})`,
  sql`public.community_can_read(${communities.tenantId}, ${communities.id})`,
);

function readableOpenCommunities(tx: Transaction, userId: string, tenantId: string) {
  return tx.select({ id: communities.id, slug: communities.slug, name: communities.name })
    .from(communities)
    .innerJoin(communityMemberships, and(eq(communityMemberships.tenantId, communities.tenantId), eq(communityMemberships.communityId, communities.id)))
    .where(readableOpenWhere(userId, tenantId))
    .orderBy(asc(communities.name), asc(communities.id));
}

/** Global search: open communities in this ministry that this person can open today. Never returns closed, archived, draft, paused, or unreadable communities. */
export async function searchWorkspaceCommunities(db: Database, userId: string, tenantId: string, raw: string, limit = 5) {
  if (!communitiesEnabled()) return [];
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return [];
  const id = z.uuid().parse(tenantId);
  return withUser(db, userId, (tx) => tx.select({ id: communities.id, slug: communities.slug, name: communities.name })
    .from(communities)
    .innerJoin(communityMemberships, and(eq(communityMemberships.tenantId, communities.tenantId), eq(communityMemberships.communityId, communities.id)))
    .where(and(
      readableOpenWhere(userId, id),
      or(
        sql`position(lower(${q}) in lower(${communities.name})) > 0`,
        sql`position(lower(${q}) in lower(coalesce(${communities.tagline}, ''))) > 0`,
      ),
    ))
    .orderBy(asc(communities.name), asc(communities.id))
    .limit(limit));
}

/** Global search: visible forum posts across open communities of this ministry, reusing `listPosts`. Never returns hidden, deleted, or held-back posts. */
export async function searchWorkspaceCommunityPosts(db: Database, userId: string, tenantId: string, raw: string, limit = 5) {
  if (!communitiesEnabled()) return [];
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return [];
  const id = z.uuid().parse(tenantId);
  const open = await withUser(db, userId, (tx) => readableOpenCommunities(tx, userId, id));
  if (!open.length) return [];
  const found = await Promise.all(open.map(async (community) => {
    try {
      const { posts } = await listPosts(db, userId, community.slug, { q });
      return posts
        // Global search never reveals held-back or Harvest-hidden posts, not even their titles to their author or staff.
        .filter((post) => !post.held && !post.harvestHidden)
        .map((post) => ({ id: post.id, slug: community.slug, title: post.title, createdAt: post.createdAt.getTime() }));
    } catch {
      return [];
    }
  }));
  return found.flat()
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map(({ id: postId, slug, title }) => ({ id: postId, slug, title }));
}

