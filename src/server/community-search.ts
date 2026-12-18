import type { Database } from "../db/client";
import { listPosts, memberDirectory } from "./community-forum";
import { chatState } from "./community-chat";
import { communityShelf } from "./community-shelf";
import { listEvents, eventsEnabled } from "./events";
import { serverNow, upcomingRange } from "./event-page";
import { publicPath } from "../lib/catalog";
import type { EventItem } from "../lib/event-view";

/** Phones: search in one community (founder mockup, "Search community"). It filters what the member can already read (each list is read under RLS by its own function), so it reveals nothing new. */
export async function searchCommunity(db: Database, userId: string, slug: string, raw: string) {
  const q = raw.trim().toLowerCase().slice(0, 80), has = (value: string | null | undefined) => (value ?? "").toLowerCase().includes(q);
  if (q.length < 2) return { products: [], channels: [], posts: [], events: [], members: [] };
  const directory = await memberDirectory(db, userId, slug);
  const [courses, downloads, posts, state, events] = await Promise.all([
    communityShelf(db, userId, slug, "course"), communityShelf(db, userId, slug, "download"),
    listPosts(db, userId, slug, {}).then((r) => r.posts, () => []),
    chatState(db, userId, slug).catch(() => null),
    eventsEnabled() ? listEvents(db, userId, directory.context.tenantId, upcomingRange(serverNow())).then((l) => l as EventItem[], () => [] as EventItem[]) : Promise.resolve([] as EventItem[]),
  ]);
  return {
    products: [...(courses?.items ?? []), ...(downloads?.items ?? [])].filter((i) => has(i.title) || has(i.summary)).slice(0, 8)
      .map((i) => ({ id: i.id, title: i.title, href: publicPath(i.kind, i.slug), icon: i.kind === "course" ? "course" : "download" })),
    channels: (state && "channels" in state ? state.channels : []).filter((c) => !c.archived && has(c.name)).slice(0, 8).map((c) => ({ id: c.id, name: c.name })),
    posts: posts.filter((p) => has(p.title) || has(p.excerpt)).slice(0, 8).map((p) => ({ id: p.id, title: p.title })),
    events: events.filter((e) => e.status === "published" && (has(e.title) || has(e.description))).slice(0, 8).map((e) => ({ id: e.id, title: e.title })),
    members: directory.members.filter((m) => has(m.name)).slice(0, 8).map((m) => ({ id: m.userId, name: m.name })),
  };
}
