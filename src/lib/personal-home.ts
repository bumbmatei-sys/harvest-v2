import { BookOpenCheck, Bookmark, Compass, NotebookPen, type LucideIcon } from "lucide-react";

/**
 * The personal Home's four quick actions (Harvest Mobile M10; since FA-8 the prototype's "Your space" pill buttons, two to a row, in place of the
 * square tiles). Founder default, 11 Dec 2026: the "quick-action bar" is this set, not the bottom tabs. Choosing and ordering them per person is M19
 * (it needs a saved layout), so every person sees this fixed set. Each opens a page that exists today: the prototype's Prayer request and Messages
 * have no personal page yet, so Learning and Discover take their places.
 */
export type PersonalQuickAction = { id: "notes" | "saved" | "learning" | "discover"; label: "notes" | "saved" | "learning" | "discover"; icon: LucideIcon; href: string };
export const personalQuickActions: readonly PersonalQuickAction[] = [
  { id: "notes", label: "notes", icon: NotebookPen, href: "/account/notes" },
  { id: "saved", label: "saved", icon: Bookmark, href: "/account/saved" },
  { id: "learning", label: "learning", icon: BookOpenCheck, href: "/account/learning" },
  { id: "discover", label: "discover", icon: Compass, href: "/discover" },
];

/** At most this many joined communities are read for the Home's notifications (one existing per-community read each). */
export const personalNoticeCommunities = 8;
/** Rows shown in each Home block before "See all". */
export const personalHomeRows = 3;

/** Newest first across communities; the first `limit` rows. */
export function latestNotices<T extends { createdAt: string }>(lists: readonly (readonly T[])[], limit: number): T[] {
  return lists.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit);
}

/** Home > Overview > Activity (FA-8): the category filters, in the prototype's order. */
export const personalActivityKinds = ["all", "ministries", "communities"] as const;
export type PersonalActivityKind = (typeof personalActivityKinds)[number];
export const parseActivityKind = (value: string | undefined): PersonalActivityKind =>
  personalActivityKinds.find((kind) => kind !== "all" && kind === value) ?? "all";

export type PersonalActivityRow =
  | { kind: "note"; key: string; title: string; course: string | null; href: string | null; at: string }
  | { kind: "course"; key: string; title: string; completed: number; href: string; at: string }
  | { kind: "community"; key: string; title: string; href: string }
  /** The person's own items (`listPersonalActivity`): no title is read, so the screen names them by kind. */
  | { kind: "ownNote" | "prayer" | "reminder" | "church"; key: string; href: string; at: string }
  /** An event the person is going to whose reminder time has passed (`dueEventReminders`). */
  | { kind: "eventReminder"; key: string; title: string; href: string; at: string; startsAt: string; timeZone: string }
  /** New public things from followed ministries, and replies to the person (`followedActivity`). */
  | { kind: "feedPost" | "feedEvent" | "feedCourse" | "feedReply"; key: string; title: string; from: string; href: string; at: string; unread: boolean };

/**
 * The person's activity from reads that already exist (no feed table): their lesson notes and course progress newest first by their own dates,
 * then the communities they belong to (a membership has no date in these reads), filtered by category. The feed comes already filtered by the same category.
 */
export function personalActivity({ notes, courses, communities, own = [], feed = [], reminders = [] }: {
  reminders?: readonly { key: string; title: string; href: string; at: string; startsAt: string; timeZone: string }[];
  notes: readonly { lessonId: string; updatedAt: string; lesson: string | null; course: { slug: string; title: string } | null }[];
  courses: readonly { slug: string; title: string; completed: number; lastActivity: string; nextLesson: string | null }[];
  communities: readonly { slug: string; name: string }[];
  own?: readonly { id: string; type: "note" | "prayer" | "reminder" | "church"; occurredAt: string; href: string }[];
  feed?: readonly { key: string; type: "post" | "event" | "course" | "reply"; title: string; from: string; href: string; at: string; unread: boolean }[];
}, kind: PersonalActivityKind): PersonalActivityRow[] {
  const dated: Extract<PersonalActivityRow, { at: string }>[] = [];
  if (kind === "all") for (const note of notes) dated.push({ kind: "note", key: `note-${note.lessonId}`, title: note.lesson ?? note.course?.title ?? "",
    course: note.lesson ? note.course?.title ?? null : null, href: note.course && note.lesson ? `/courses/${encodeURIComponent(note.course.slug)}/learn?lesson=${note.lessonId}` : null, at: note.updatedAt });
  if (kind === "all") for (const course of courses) if (course.completed > 0) dated.push({ kind: "course", key: `course-${course.slug}`, title: course.title,
    completed: course.completed, href: `/courses/${encodeURIComponent(course.slug)}/learn${course.nextLesson ? `?lesson=${course.nextLesson}` : ""}`, at: course.lastActivity });
  // A followed church is part of Ministries; the person's own notes, prayers and reminders show under All.
  for (const item of own) if (kind === "all" || (kind === "ministries" && item.type === "church"))
    dated.push({ kind: item.type === "note" ? "ownNote" : item.type, key: `${item.type}-${item.id}`, href: item.href, at: item.occurredAt });
  if (kind === "all") for (const item of reminders) dated.push({ kind: "eventReminder", ...item, key: `event-reminder-${item.key}` });
  const feedKind = { post: "feedPost", event: "feedEvent", course: "feedCourse", reply: "feedReply" } as const;
  for (const item of feed) dated.push({ kind: feedKind[item.type], key: item.key, title: item.title, from: item.from, href: item.href, at: item.at, unread: item.unread });
  dated.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const joined: PersonalActivityRow[] = kind === "all" || kind === "communities"
    ? communities.map((community) => ({ kind: "community", key: `community-${community.slug}`, title: community.name, href: `/communities/${encodeURIComponent(community.slug)}/forum` })) : [];
  return [...dated, ...joined];
}

/** A steady position in the series colours for a name (FA-8: the tinted tiles of the free app Home), so the same course or person keeps its colour. */
export function seriesIndex(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash % 4;
}
/** Up to two initials of a name, for a tinted tile when there is no picture. */
export const nameInitials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => [...part][0] ?? "").join("").slice(0, 2).toLocaleUpperCase();

/** Where a person's own prayer or reminder opens: its sheet on Prayer, or its day and sheet on Calendar. */
export const personalItemHref = (type: "prayer" | "reminder", id: string, dueOn: string | null) => type === "prayer" ? `/account/prayer?open=${encodeURIComponent(id)}`
  : `/account/calendar?open=${encodeURIComponent(id)}${dueOn ? `&day=${dueOn}` : ""}`;
