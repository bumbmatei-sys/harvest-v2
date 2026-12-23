import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { activityReads } from "../db/schema";
import { latestBlogPosts } from "./blog";
import { churchDirectoryListingEnabled } from "./church-directory";
import { communitiesEnabled } from "./communities-mode";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { followedMinistries } from "./follows";
import { listedPublicEvents } from "./public-events";
import { withUser } from "./tenancy";

// A dated feed of new public things from followed ministries (since the follow), and replies to the person. Nothing is copied: each item is read from the same
// public reader a visitor uses, so what stops being public leaves the feed. No scores, streaks, emails or push.
export const feedKinds = ["all", "ministries", "communities"] as const;
export type FeedKind = (typeof feedKinds)[number];
export type FeedItem = { key: string; type: "post" | "event" | "course" | "reply"; title: string; from: string; href: string; at: string; unread: boolean };
type Entry = Omit<FeedItem, "unread">;

/** The most followed ministries one feed reads, newest follows first. */
export const feedMinistries = 20;
const perSource = 5, feedSize = 50, atOnce = 4;

async function fromMinistries(db: Database, userId: string): Promise<Entry[]> {
  if (!churchDirectoryListingEnabled()) return [];
  const followed = (await followedMinistries(db, userId)).filter((ministry) => ministry.name !== null).slice(0, feedMinistries);
  // A few ministries at a time: each takes up to three reads.
  const read = async (ministry: (typeof followed)[number]): Promise<Entry[]> => {
    const from = ministry.name!, since = Date.parse(ministry.since);
    const [posts, events, courses] = await Promise.all([
      latestBlogPosts(db, ministry.tenantId, { limit: perSource }),
      ministry.handle ? listedPublicEvents(db, ministry.handle) : [],
      freeCatalogEnabled()
        ? db.execute<{ data: { items: { id: string; slug: string; name: string; updatedAt: string }[] } | null }>(
          sql`select public.creator_listings(${ministry.tenantId}::uuid, 'course', null::timestamptz, null::uuid, ${perSource}) as data`).then(({ rows }) => rows[0].data?.items ?? [])
        : [],
    ]);
    // Only what appeared after the person started following: a follow is not a back catalogue.
    return [
      ...posts.map((post): Entry => ({ key: `post-${ministry.tenantId}-${post.slug}`, type: "post", title: post.title, from, href: post.path, at: post.publishedAt })),
      ...events.filter((event) => Date.parse(event.listedAt) >= since).slice(0, perSource).map((event): Entry => ({ key: `event-${ministry.tenantId}-${event.slug}`, type: "event", title: event.title, from,
        href: `/@${encodeURIComponent(ministry.handle!)}/events/${encodeURIComponent(event.slug)}`, at: event.listedAt })),
      ...courses.map((course): Entry => ({ key: `course-${course.id}`, type: "course", title: course.name, from, href: `/courses/${encodeURIComponent(course.slug)}`, at: course.updatedAt })),
    ].filter((entry) => Date.parse(entry.at) >= since);
  };
  const entries: Entry[] = [];
  for (let from = 0; from < followed.length; from += atOnce) entries.push(...(await Promise.all(followed.slice(from, from + atOnce).map(read))).flat());
  return entries;
}

/** Replies to the person's own posts and in threads they are in, as their notifications already record them, only where they can still read. */
async function repliesToMe(db: Database, userId: string): Promise<Entry[]> {
  if (!communitiesEnabled()) return [];
  const { rows } = await withUser(db, userId, (tx) => tx.execute<{ id: string; title: string; community: string; slug: string; postId: string; at: string }>(sql`
    select n.id, p.title, c.name as community, c.slug, p.id as "postId", n.created_at as at
    from community_notifications n
    join communities c on c.id = n.community_id
    join community_posts p on p.id = n.post_id and p.removed_at is null and p.held_at is null
    join community_comments r on n.target_type = 'comment' and r.id::text = n.target_id and r.removed_at is null and r.held_at is null and not public.community_harvest_hidden(r.id)
    where n.recipient_id = ${userId} and n.in_app and n.kind in ('reply', 'thread_reply') and public.community_can_read(n.tenant_id, n.community_id)
    order by n.created_at desc, n.id limit ${feedSize}`));
  return rows.map((row) => ({ key: `reply-${row.id}`, type: "reply", title: row.title, from: row.community, href: `/communities/${encodeURIComponent(row.slug)}/posts/${row.postId}`, at: row.at }));
}

export async function followedActivity(db: Database, userId: string, kind: FeedKind = "all"): Promise<{ items: FeedItem[] }> {
  const [ministries, replies, read] = await Promise.all([
    kind === "communities" ? [] : fromMinistries(db, userId),
    kind === "ministries" ? [] : repliesToMe(db, userId),
    withUser(db, userId, async (tx) => (await tx.select({ until: activityReads.readUntil }).from(activityReads))[0]?.until ?? null),
  ]);
  const items = [...ministries, ...replies]
    .map((entry) => ({ ...entry, at: new Date(entry.at).toISOString(), unread: !read || new Date(entry.at) > read }))
    .sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key))
    .slice(0, feedSize);
  return { items };
}

/** "Mark all read": everything up to now. */
export async function markActivityRead(db: Database, userId: string): Promise<{ readUntil: string }> {
  const now = new Date();
  await withUser(db, userId, (tx) => tx.insert(activityReads).values({ userId, readUntil: now }).onConflictDoUpdate({ target: activityReads.userId, set: { readUntil: now } }));
  return { readUntil: now.toISOString() };
}
