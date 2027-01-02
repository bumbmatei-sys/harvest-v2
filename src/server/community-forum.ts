import { cache } from "react";
import { commentPage, memberPage } from "../lib/community-lists";
import { onceAsMember } from "./once";
import { and, asc, desc, eq, isNull, or, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { communities, communityCategories, communityComments, communityFiles, communityLikes, communityMemberships, communityPosts, users } from "../db/schema";
import { commentInput, forumItemKinds, forumSorts, postInput, type ForumItemKind, type ForumPostDetailsInput, type ForumSort } from "../lib/forum";
import { plainText, sanitizeRichText, type RichDoc } from "../lib/rich-text";
import { videoEmbed } from "../lib/video-embed";
import { defaultPrefs, type NotificationPrefs } from "../lib/notifications";
import { communityCan } from "../lib/community-permissions";
import { message } from "../i18n/messages";
import { communitySlug } from "./communities";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";
import { harvestDeleteOwn } from "./community-takedown";

// PR 4b (C09/C10): the member forum. Reads run in withUser through community_can_read (RLS); every write goes
// through a definer in migration 0038, which re-checks membership, roles, hosts-only categories and switches.
export type ForumContext = { id: string; tenantId: string; slug: string; name: string; description: string | null; rulesList: string[]; role: string;
  canModerate: boolean; forumPosting: "everyone" | "hosts"; canCreatePost: boolean; chatEnabled: boolean; /** M20: the owners turned member invite links on (and invitations are an admission path), so members can get their own link. */ memberInvites: boolean; mutedUntil: Date | null; /** Read-only: the owner archived it. */ archived: boolean; prefs: NotificationPrefs; notificationsSince: Date;
  welcome: { message: string | null; introCategoryId: string | null; dismissed: boolean }; categories: { id: string; name: string; emoji: string | null; hostsOnly: boolean }[] };

const notFound = () => new AccessError(404, message("Errors.communityNotFound"));
const readable = async (tx: Transaction, tenantId: string, communityId: string) =>
  (await tx.execute<{ ok: boolean }>(sql`select public.community_can_read(${tenantId}::uuid, ${communityId}::uuid) as ok`)).rows[0]?.ok === true;

/**
 * The member's view of a community, read once per page render (Phase 8 speed, 14 Dec 2026): the member frame, the page and its helpers (warnings,
 * the member list, notification and moderation counts) each ask for it, and on Cloudflare every one of those reads is its own database round trip.
 * Within one render React's request cache shares a found context for the same person and community; outside a render (route handlers, actions'
 * own reads, jobs) the cache does not apply and every call reads again. Only a found context stays shared (a read in flight is shared until it answers): "not a member" is read afresh, and
 * every read and write still runs under the person's row security or a definer that re-checks membership.
 */
const contextMemo = cache((): Map<string, Promise<ForumContext | null>> => new Map());
function context(tx: Transaction, userId: string, slug: string): Promise<ForumContext | null> {
  const memo = contextMemo(), key = `${userId}\u0000${slug}`, known = memo.get(key);
  if (known) return known;
  // The read in flight is shared too (a layout and a page asking at once); "not a member" or an error is dropped, so the next ask reads again.
  const read = readContext(tx, userId, slug);
  memo.set(key, read);
  read.then((found) => { if (!found && memo.get(key) === read) memo.delete(key); }, () => { if (memo.get(key) === read) memo.delete(key); });
  return read;
}
async function readContext(tx: Transaction, userId: string, slug: string): Promise<ForumContext | null> {
  const parsed = communitySlug.safeParse(slug);
  if (!parsed.success) return null;
  // communities_member: visible only through the caller's active membership.
  const [row] = await tx.select({ id: communities.id, tenantId: communities.tenantId, slug: communities.slug, name: communities.name, description: communities.description,
    rulesList: communities.rulesList, forumPosting: communities.forumPosting, chatEnabled: communities.chatEnabled, allowInvite: communities.allowInvite, memberInvitesEnabled: communities.memberInvitesEnabled, status: communities.status, role: communityMemberships.role, mutedUntil: communityMemberships.mutedUntil,
    welcomeMessage: communities.welcomeMessage, archivedAt: communities.archivedAt, introCategoryId: communities.introCategoryId, joinedAt: communityMemberships.joinedAt, rowCreatedAt: communityMemberships.createdAt,
    notifyReplies: communityMemberships.notifyReplies, notifyLikes: communityMemberships.notifyLikes, notifyAnnouncements: communityMemberships.notifyAnnouncements,
    notificationsMuted: communityMemberships.notificationsMuted, emailFrequency: communityMemberships.emailFrequency, seenAt: communityMemberships.notificationsSeenAt, welcomeDismissedAt: communityMemberships.welcomeDismissedAt })
    .from(communities).innerJoin(communityMemberships, and(eq(communityMemberships.tenantId, communities.tenantId), eq(communityMemberships.communityId, communities.id)))
    .where(and(eq(communities.slug, parsed.data), eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active")));
  if (!row || row.status !== "published" || !(await readable(tx, row.tenantId, row.id))) return null;
  const categories = await tx.select({ id: communityCategories.id, name: communityCategories.name, emoji: communityCategories.emoji, hostsOnly: communityCategories.hostsOnly })
    .from(communityCategories).where(eq(communityCategories.communityId, row.id)).orderBy(asc(communityCategories.position), asc(communityCategories.createdAt));
  const { canModerate, mutedUntil, canCreatePost } = posting(row, categories);
  return { id: row.id, tenantId: row.tenantId, slug: row.slug, name: row.name, description: row.description, rulesList: row.rulesList, role: row.role,
    canModerate, forumPosting: row.forumPosting, canCreatePost,
    chatEnabled: row.chatEnabled, memberInvites: row.allowInvite && row.memberInvitesEnabled, mutedUntil, archived: row.archivedAt !== null,
    prefs: { ...defaultPrefs, replies: row.notifyReplies, likes: row.notifyLikes, announcements: row.notifyAnnouncements, muted: row.notificationsMuted, email: row.emailFrequency },
    notificationsSince: row.seenAt ?? row.joinedAt ?? row.rowCreatedAt,
    welcome: { message: row.welcomeMessage, introCategoryId: row.introCategoryId, dismissed: row.welcomeDismissedAt !== null }, categories };
}

/** May this member start a post: not muted, not archived, and either a host or a community where members may post in at least one category. */
function posting(row: { role: Parameters<typeof communityCan>[0]; mutedUntil: Date | null; archivedAt: Date | null; forumPosting: string }, categories: readonly { hostsOnly: boolean }[]) {
  const canModerate = communityCan(row.role, "community:moderate");
  const mutedUntil = row.mutedUntil && row.mutedUntil > new Date() ? row.mutedUntil : null;
  return { canModerate, mutedUntil, canCreatePost: !mutedUntil && !row.archivedAt && (canModerate || (row.forumPosting === "everyone" && categories.some((c) => !c.hostsOnly))) };
}

/**
 * Where this person may start a post, and in which category, across their first `limit` communities by name: the same rules as one community's view
 * (active membership, published, community_can_read, `posting`), in two reads however many communities there are.
 */
export function postingCommunities(db: Database, userId: string, limit: number) {
  return withUser(db, userId, async (tx) => {
    const joined = await tx.select({ id: communities.id, slug: communities.slug, name: communities.name, forumPosting: communities.forumPosting, archivedAt: communities.archivedAt,
      role: communityMemberships.role, mutedUntil: communityMemberships.mutedUntil, readable: sql<boolean>`public.community_can_read(${communities.tenantId}, ${communities.id})` })
      .from(communityMemberships).innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
      .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
      .orderBy(communities.name).limit(limit);
    const open = joined.filter((row) => row.readable && communitySlug.safeParse(row.slug).success);
    if (!open.length) return [];
    const categories = await tx.select({ communityId: communityCategories.communityId, id: communityCategories.id, hostsOnly: communityCategories.hostsOnly }).from(communityCategories)
      .where(inArray(communityCategories.communityId, open.map((row) => row.id))).orderBy(asc(communityCategories.position), asc(communityCategories.createdAt));
    return open.flatMap((row) => {
      const own = categories.filter((category) => category.communityId === row.id), { canModerate, canCreatePost } = posting(row, own);
      const category = canCreatePost ? own.find((item) => canModerate || !item.hostsOnly) : undefined;
      return category ? [{ slug: row.slug, name: row.name, categoryId: category.id }] : [];
    });
  });
}

/** The member's view of a community, or null when they may not read it (all callers answer 404). */
export { context as forumContextTx };
export function forumContext(db: Database, userId: string, slug: string) { return withUser(db, userId, (tx) => context(tx, userId, slug)); }

type ForumPhoto = { id: string; name: string; mime: string; size: number };
export type ForumItemCard = { id: string; title: string; href: string; cover: string | null; price: "free" | null };
export type ForumItemReference = { kind: ForumItemKind; id: string };
type LinkedCard = ForumItemReference & (
  ({ available: true } & ForumItemCard) | { available: false; title?: string }
);
export type ForumPostDetails = {
  location: string | null;
  feeling: ForumPostDetailsInput["feeling"];
  photos: ForumPhoto[];
  mentions: { userId: string; name: string }[];
  linkedItems: LinkedCard[];
};
const noDetails: ForumPostDetails = { location: null, feeling: null, photos: [], mentions: [], linkedItems: [] };

async function loadPostDetails(tx: Transaction, slug: string, ids: string[]) {
  if (!ids.length) return new Map<string, { details: ForumPostDetails; former_member: boolean }>();
  const { rows } = await tx.execute<{ post_id: string; details: ForumPostDetails; former_member: boolean }>(sql`
    select * from public.community_forum_read_details(${slug}, ${"{" + ids.join(",") + "}"}::uuid[])`);
  return new Map(rows.map(({ post_id, details, former_member }) => [post_id, { former_member, details: {
    ...details, linkedItems: details.linkedItems.map((link) => link.available ? link : { ...link, title: message("CommunityForum.linkUnavailable") }),
  } }]));
}

export type PostSummary = { id: string; title: string; excerpt: string; authorId: string | null; authorName: string | null; categoryId: string; pinned: boolean;
  createdAt: Date; editedAt: Date | null; likes: number; comments: number; liked: boolean; likesOff: boolean; coverFileId: string | null; hasVideo: boolean; held: boolean; harvestHidden: boolean;
  postDetails?: ForumPostDetails };

const likeCount = (target: "post" | "comment", idColumn: typeof communityPosts.id | typeof communityComments.id, since?: Date) =>
  sql<number>`(select count(*)::int from ${communityLikes} l where l.target_type = ${target} and l.target_id = ${idColumn}${since ? sql` and l.created_at >= ${since}` : sql``})`;
const likedBy = (target: "post" | "comment", idColumn: typeof communityPosts.id | typeof communityComments.id, userId: string) =>
  sql<boolean>`exists (select 1 from ${communityLikes} l where l.target_type = ${target} and l.target_id = ${idColumn} and l.user_id = ${userId})`;

// 0184: Harvest staff hid it. Row security already limits such rows to their author and the community's staff, who see a marker.
const harvestHidden = (idColumn: typeof communityPosts.id | typeof communityComments.id) => sql<boolean>`public.community_harvest_hidden(${idColumn})`;

const listInput = z.object({ category: z.uuid().optional(), sort: z.enum(forumSorts).default("new"), page: z.coerce.number().int().min(1).max(1000).default(1),
  /** Phones: the community search matches the title or text of any post (not only the first page). Matched literally, case-insensitively. */ q: z.string().trim().min(2).max(80).optional() }).strict();
export const forumPageSize = 50;

export async function listPosts(db: Database, userId: string, slug: string, raw: unknown = {}, /** A screen that shows fewer (the Overview: one) asks for fewer, so that no more details are read. */ size = forumPageSize) {
  const input = listInput.parse(raw);
  return withUser(db, userId, async (tx) => {
    const ctx = await context(tx, userId, slug);
    if (!ctx) throw notFound();
    const week = new Date(Date.now() - 7 * 864e5), best = likeCount("post", communityPosts.id, week);
    const rows = await tx.select({ id: communityPosts.id, title: communityPosts.title, bodyText: communityPosts.bodyText, authorId: communityPosts.authorId, authorName: users.name,
      categoryId: communityPosts.categoryId, pinned: communityPosts.pinned, createdAt: communityPosts.createdAt, editedAt: communityPosts.editedAt,
      likes: likeCount("post", communityPosts.id), liked: likedBy("post", communityPosts.id, userId), likesOff: communityPosts.likesOff,
      comments: sql<number>`(select count(*)::int from ${communityComments} c where c.post_id = ${communityPosts.id} and c.removed_at is null and c.held_at is null)`,
      coverFileId: communityPosts.coverFileId, videoUrl: communityPosts.videoUrl, held: sql<boolean>`${communityPosts.heldAt} is not null`, harvestHidden: harvestHidden(communityPosts.id) })
      .from(communityPosts).leftJoin(users, eq(users.id, communityPosts.authorId))
      // Held posts (C12a) are listed only for their author; hosts review them in the moderation page.
      .where(and(eq(communityPosts.communityId, ctx.id), isNull(communityPosts.removedAt), or(isNull(communityPosts.heldAt), eq(communityPosts.authorId, userId)),
        input.category ? eq(communityPosts.categoryId, input.category) : undefined,
        input.q ? or(sql`position(lower(${input.q}) in lower(${communityPosts.title})) > 0`, sql`position(lower(${input.q}) in lower(${communityPosts.bodyText})) > 0`) : undefined))
      .orderBy(...(input.sort === "best" ? [desc(best), desc(communityPosts.createdAt)] : [desc(communityPosts.pinned), desc(communityPosts.createdAt)]))
      .limit(size + 1).offset((input.page - 1) * size);
    const hasMore = rows.length > size;
    const page = rows.slice(0, size);
    const details = await loadPostDetails(tx, ctx.slug, page.map((row) => row.id));
    return { context: ctx, sort: input.sort as ForumSort, page: input.page, hasMore, posts: page.map(({ bodyText, videoUrl, ...row }): PostSummary => {
      const detail = details.get(row.id);
      return { ...row, ...(detail?.former_member ? { authorId: null, authorName: null } : {}),
        postDetails: detail?.details ?? noDetails, excerpt: bodyText.replace(/\s+/g, " ").slice(0, 220), hasVideo: Boolean(videoUrl) };
    }) };
  });
}

export async function getPost(db: Database, userId: string, slug: string, postId: string, shown: number = commentPage) {
  const id = z.uuid().safeParse(postId);
  if (!id.success) throw notFound();
  return withUser(db, userId, async (tx) => {
    const ctx = await context(tx, userId, slug);
    if (!ctx) throw notFound();
    const [post] = await tx.select({ id: communityPosts.id, title: communityPosts.title, body: communityPosts.body, authorId: communityPosts.authorId, authorName: users.name,
      categoryId: communityPosts.categoryId, pinned: communityPosts.pinned, createdAt: communityPosts.createdAt, editedAt: communityPosts.editedAt, videoUrl: communityPosts.videoUrl,
      coverFileId: communityPosts.coverFileId, commentsOff: communityPosts.commentsOff, likesOff: communityPosts.likesOff,
      likes: likeCount("post", communityPosts.id), liked: likedBy("post", communityPosts.id, userId), held: sql<boolean>`${communityPosts.heldAt} is not null`,
      harvestHidden: harvestHidden(communityPosts.id) })
      .from(communityPosts).leftJoin(users, eq(users.id, communityPosts.authorId))
      .where(and(eq(communityPosts.communityId, ctx.id), eq(communityPosts.id, id.data), isNull(communityPosts.removedAt),
        ctx.canModerate ? undefined : or(isNull(communityPosts.heldAt), eq(communityPosts.authorId, userId))));
    if (!post) throw notFound();
    const attachments = await tx.select({ id: communityFiles.id, name: communityFiles.name, mime: communityFiles.mime, size: communityFiles.size })
      .from(communityFiles).where(and(eq(communityFiles.postId, post.id), eq(communityFiles.kind, "attachment"), eq(communityFiles.status, "ready")))
      .orderBy(asc(communityFiles.createdAt));
    const comments = await tx.select({ id: communityComments.id, body: communityComments.body, authorId: communityComments.authorId, authorName: users.name,
      createdAt: communityComments.createdAt, updatedAt: communityComments.updatedAt, likes: likeCount("comment", communityComments.id),
      liked: likedBy("comment", communityComments.id, userId), held: sql<boolean>`${communityComments.heldAt} is not null`, harvestHidden: harvestHidden(communityComments.id),
      // C12b: previous versions are readable only by hosts (RLS), so everyone else counts zero.
      edits: sql<number>`(select count(*)::int from community_comment_revisions r where r.comment_id = ${communityComments.id})` })
      .from(communityComments).leftJoin(users, eq(users.id, communityComments.authorId))
      .where(and(eq(communityComments.postId, post.id), isNull(communityComments.removedAt),
        ctx.canModerate ? undefined : or(isNull(communityComments.heldAt), eq(communityComments.authorId, userId))))
      // The newest are read, so a long thread never stops showing what was just written; one more tells whether earlier ones are left.
      .orderBy(desc(communityComments.createdAt), desc(communityComments.id)).limit(shown + 1);
    const earlier = comments.length > shown;
    // The number shown beside the post is of all of them, also those not read yet.
    const [{ total }] = earlier ? await tx.select({ total: sql<number>`count(*)::int` }).from(communityComments).where(and(eq(communityComments.postId, post.id), isNull(communityComments.removedAt),
      ctx.canModerate ? undefined : or(isNull(communityComments.heldAt), eq(communityComments.authorId, userId)))) : [{ total: comments.length }];
    comments.splice(shown);
    comments.reverse();
    // Rendered content is re-sanitized on every read: stored JSON is never trusted as markup.
    const body: RichDoc = sanitizeRichText(post.body) ?? { type: "doc", content: [{ type: "paragraph" }] };
    const detail = (await loadPostDetails(tx, ctx.slug, [post.id])).get(post.id);
    const postDetails = detail?.details ?? noDetails;
    const photos = new Set(postDetails.photos.map((photo) => photo.id));
    return { context: ctx, post: { ...post, ...(detail?.former_member ? { authorId: null, authorName: null } : {}),
      body, video: post.videoUrl ? videoEmbed(post.videoUrl) : null, postDetails },
      attachments: attachments.filter((attachment) => !photos.has(attachment.id)), comments, earlier, total };
  });
}

/** One post's title and first words for someone who may read it now, under the same rules as `getPost`; null for anyone else. */
export async function readablePost(tx: Transaction, userId: string, slug: string, postId: string): Promise<{ title: string; excerpt: string; communityName: string } | null> {
  const ctx = await context(tx, userId, slug);
  if (!ctx) return null;
  const [post] = await tx.select({ title: communityPosts.title, bodyText: communityPosts.bodyText }).from(communityPosts)
    .where(and(eq(communityPosts.communityId, ctx.id), eq(communityPosts.id, postId), isNull(communityPosts.removedAt),
      ctx.canModerate ? undefined : or(isNull(communityPosts.heldAt), eq(communityPosts.authorId, userId))));
  return post ? { title: post.title, excerpt: post.bodyText.replace(/\s+/g, " ").slice(0, 220), communityName: ctx.name } : null;
}

type Outcome = { outcome: string; id: string | null };
const refusal = (outcome: string) => outcome === "forbidden" ? new AccessError(403, message("Errors.forumActionNotAllowed"))
  : outcome === "muted" ? new AccessError(403, message("Errors.forumMuted"))
  : outcome === "duplicate" ? new AccessError(409, message("Errors.reportDuplicate"))
  : outcome === "invalid" ? new AccessError(400, message("Errors.forumInputInvalid")) : notFound();
export async function forumDefiner(db: Database, userId: string, statement: ReturnType<typeof sql>, ok: string[] = ["ok"], refusals: Partial<Record<string, () => AccessError>> = {}) {
  return withUser(db, userId, (tx) => forumDefinerIn(tx, statement, ok, refusals));
}
async function forumDefinerIn(tx: Transaction, statement: ReturnType<typeof sql>, ok: string[] = ["ok"], refusals: Partial<Record<string, () => AccessError>> = {}) {
  const result = (await tx.execute<{ v: Outcome }>(statement)).rows[0].v;
  if (!ok.includes(result.outcome)) throw (refusals[result.outcome] ?? (() => refusal(result.outcome)))();
  return result;
}

/** Whether the caller's post as stored is already exactly this edit: words, choices, files and details. */
async function storedPostIs(tx: Transaction, slug: string, id: string, input: z.infer<typeof postInput>, body: RichDoc, video: string | null) {
  const [same] = await tx.select({ id: communityPosts.id }).from(communityPosts).where(and(eq(communityPosts.id, id), isNull(communityPosts.removedAt),
    eq(communityPosts.categoryId, input.categoryId), eq(communityPosts.title, input.title), sql`${communityPosts.body} = ${JSON.stringify(body)}::jsonb`,
    sql`${communityPosts.videoUrl} is not distinct from ${video}`, sql`${communityPosts.coverFileId} is not distinct from ${input.coverFileId ?? null}::uuid`,
    eq(communityPosts.commentsOff, input.commentsOff), eq(communityPosts.likesOff, input.likesOff)));
  if (!same) return false;
  const details = (await loadPostDetails(tx, slug, [id])).get(id)?.details ?? noDetails, sent = input.postDetails;
  // Photos, people and links keep their order, so a changed order is a change. Attachments have none.
  const list = (values: string[]) => values.join();
  if (sent && (list(details.photos.map((photo) => photo.id)) !== list(sent.photoIds) || details.location !== sent.location || details.feeling !== sent.feeling
    || list(details.mentions.map((person) => person.userId)) !== list(sent.mentionIds)
    || list(details.linkedItems.map((item) => item.available ? `${item.kind}:${item.id}` : "gone")) !== list(sent.linkedItems.map((item) => `${item.kind}:${item.id}`)))) return false;
  const set = (values: string[]) => [...values].sort().join();
  const files = await tx.select({ id: communityFiles.id }).from(communityFiles).where(eq(communityFiles.postId, id));
  const expected = [...input.attachmentIds, ...(sent?.photoIds ?? details.photos.map((photo) => photo.id)), ...(input.coverFileId ? [input.coverFileId] : [])];
  return set(files.map((file) => file.id)) === set(expected);
}

/** Create a post, or edit the caller's own post (postId). Rich text and video links are validated here first. */
export async function savePost(db: Database, userId: string, slug: string, raw: unknown, postId?: string, key?: unknown) {
  const input = postInput.parse(raw), parsed = communitySlug.parse(slug), id = postId ? z.uuid().parse(postId) : null;
  const body = sanitizeRichText(input.body);
  if (!body) throw new AccessError(400, message("Errors.forumBodyInvalid"));
  const video = input.videoUrl ? input.videoUrl.trim() : null;
  if (video && !videoEmbed(video)) throw new AccessError(400, message("Errors.forumVideoInvalid"));
  const attachments = `{${input.attachmentIds.join(",")}}`;
  const save = sql`select public.community_post_save_details(${parsed}, ${id}::uuid, ${input.categoryId}::uuid, ${input.title}, ${JSON.stringify(body)}::jsonb,
    ${plainText(body).slice(0, 20000)}, ${video}, ${input.coverFileId ?? null}::uuid, ${attachments}::uuid[], ${input.commentsOff}, ${input.likesOff},
    ${input.postDetails ? JSON.stringify(input.postDetails) : null}::jsonb) as v`;
  // A new post pressed again after a lost answer is the first one (done-twice).
  // Two windows on one post: the second save must not take the first one's words or photos away without a word.
  if (id && input.editedAt !== undefined) return withUser(db, userId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`community_post_edit:${id}`}, 0))`);
    const [now] = await tx.select({ authorId: communityPosts.authorId, editedAt: communityPosts.editedAt }).from(communityPosts).where(eq(communityPosts.id, id));
    // Who may write comes first: someone else is told so by the save below, not that the post changed.
    if (now?.authorId === userId && (now.editedAt?.toISOString() ?? null) !== input.editedAt) {
      // The answer to an earlier press can be lost. What is stored already is what is being sent: saved.
      if (await storedPostIs(tx, parsed, id, input, body, video)) return { outcome: "ok", id };
      throw new AccessError(409, message("Errors.forumPostChanged"));
    }
    return forumDefinerIn(tx, save, ["ok", "held"]);
  });
  const member = id || !key ? null : await forumContext(db, userId, parsed);
  if (!member) return forumDefiner(db, userId, save, ["ok", "held"]);
  return onceAsMember(db, { tenantId: member.tenantId, userId, kind: "community.post", key, input: { slug: parsed, ...input } }, async (tx) => forumDefinerIn(tx, save, ["ok", "held"]) as Promise<Outcome & { id: string }>);
}

const pickerInput = z.object({ kind: z.enum(forumItemKinds), q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(1000).default(1) }).strict();

export function forumItemPicker(db: Database, userId: string, slug: string, raw: unknown) {
  const input = pickerInput.parse(raw), parsed = communitySlug.parse(slug);
  return withUser(db, userId, async (tx) => {
    const { rows: [{ result }] } = await tx.execute<{ result: { outcome: string; items: ForumItemCard[] } }>(sql`
      select public.community_forum_picker(${parsed}, ${input.kind}, ${input.q}, ${input.page}) as result`);
    if (result.outcome !== "ok") throw refusal(result.outcome);
    return { kind: input.kind, page: input.page, hasMore: result.items.length > 25, items: result.items.slice(0, 25) };
  });
}

// A community Harvest paused answers "not found" here; its members may still delete their own content (community-takedown.ts).
const orOwnPausedDelete = async (db: Database, userId: string, slug: string, type: "post" | "comment", id: string, run: () => Promise<Outcome>): Promise<Outcome> => {
  try { return await run(); } catch (error) {
    if (error instanceof AccessError && error.status === 404 && await harvestDeleteOwn(db, userId, slug, type, id)) return { outcome: "ok", id };
    throw error;
  }
};
export function deletePost(db: Database, userId: string, slug: string, postId: string) {
  return orOwnPausedDelete(db, userId, slug, "post", postId, () => forumDefiner(db, userId, sql`select public.community_post_delete(${communitySlug.parse(slug)}, ${z.uuid().parse(postId)}::uuid) as v`));
}

export async function saveComment(db: Database, userId: string, slug: string, postId: string, raw: unknown, commentId?: string, key?: unknown) {
  const { body } = commentInput.parse(raw), parsed = communitySlug.parse(slug), post = z.uuid().parse(postId);
  const save = sql`select public.community_comment_save(${parsed}, ${post}::uuid,
    ${commentId ? z.uuid().parse(commentId) : null}::uuid, ${body}) as v`;
  const member = commentId || !key ? null : await forumContext(db, userId, parsed);
  if (!member) return forumDefiner(db, userId, save, ["ok", "held"]);
  return onceAsMember(db, { tenantId: member.tenantId, userId, kind: "community.reply", key, input: { slug: parsed, post, body } }, async (tx) => forumDefinerIn(tx, save, ["ok", "held"]) as Promise<Outcome & { id: string }>);
}

export function deleteComment(db: Database, userId: string, slug: string, commentId: string) {
  return orOwnPausedDelete(db, userId, slug, "comment", commentId, () => forumDefiner(db, userId, sql`select public.community_comment_delete(${communitySlug.parse(slug)}, ${z.uuid().parse(commentId)}::uuid) as v`));
}

const likeInput = z.object({ targetType: z.enum(["post", "comment"]), targetId: z.uuid() }).strict();
export async function toggleLike(db: Database, userId: string, slug: string, raw: unknown) {
  const input = likeInput.parse(raw);
  const result = await forumDefiner(db, userId, sql`select public.community_like_toggle(${communitySlug.parse(slug)}, ${input.targetType}, ${input.targetId}::uuid) as v`, ["liked", "unliked"]);
  return { liked: result.outcome === "liked" };
}

const moderateInput = z.object({ action: z.enum(["pin", "unpin", "remove_post", "remove_comment"]), targetId: z.uuid() }).strict();
export function moderate(db: Database, userId: string, slug: string, raw: unknown) {
  const input = moderateInput.parse(raw);
  return forumDefiner(db, userId, sql`select public.community_moderate(${communitySlug.parse(slug)}, ${input.action}, ${input.targetId}::uuid) as v`);
}

export type DirectoryMember = { userId: string; name: string; role: string; joinedAt: string | null };
export async function memberDirectory(db: Database, userId: string, slug: string, search: { query?: string; limit?: number } = {}) {
  const limit = search.limit ?? memberPage;
  return withUser(db, userId, async (tx) => {
    const ctx = await context(tx, userId, slug);
    if (!ctx) throw notFound();
    // One row more than asked tells whether there are others.
    const rows = (await tx.execute<{ v: DirectoryMember }>(sql`select public.community_member_directory_page(${ctx.slug}, ${search.query ?? null}, ${limit + 1}) as v`)).rows.map((r) => r.v);
    return { context: ctx, members: rows.slice(0, limit), more: rows.length > limit };
  });
}
