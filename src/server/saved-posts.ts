import "server-only";
import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { communityPostSaves } from "../db/schema";
import { message } from "../i18n/messages";
import { requireAccount } from "./account-lock";
import { communitySlug } from "./communities";
import { communitiesEnabled } from "./communities-mode";
import { readablePost } from "./community-forum";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

// A person's saved community posts. Only the reference is kept: the words are read live under the community's own access rules, so someone who
// leaves or loses access sees that a post was there and never what it says. A deleted post leaves the list (0289).
export const maxSavedPosts = 500, savedPostsPage = 20;
const missing = () => new AccessError(404, message("Errors.communityNotFound"));
const open = () => { if (!communitiesEnabled()) throw missing(); };

export type SavedPost =
  | { postId: string; savedAt: string; available: true; title: string; excerpt: string; communityName: string; href: string }
  | { postId: string; savedAt: string; available: false };

// Saving names the community, so the post is checked under its rules. Removing needs only the post: someone who lost access can still clear it.
const input = z.union([z.strictObject({ community: communitySlug, postId: z.uuid(), saved: z.literal(true) }), z.strictObject({ community: communitySlug.optional(), postId: z.uuid(), saved: z.literal(false) })]);

export async function setSavedPost(db: Database, userId: string, raw: unknown): Promise<{ saved: boolean }> {
  open();
  const command = input.parse(raw), { postId } = command;
  return withUser(db, userId, async (tx) => {
    await requireAccount(tx, userId);
    if (!command.saved) {
      await tx.delete(communityPostSaves).where(and(eq(communityPostSaves.userId, userId), eq(communityPostSaves.postId, postId)));
      return { saved: false };
    }
    const { community } = command;
    if (!(await readablePost(tx, userId, community, postId))) throw missing();
    const [{ n }] = await tx.select({ n: count() }).from(communityPostSaves).where(eq(communityPostSaves.userId, userId));
    if (n >= maxSavedPosts) throw new AccessError(429, message("Errors.somethingWentWrongPleaseTryAgain"));
    await tx.insert(communityPostSaves).values({ userId, postId, communitySlug: community }).onConflictDoNothing();
    return { saved: true };
  });
}

/** Which of these posts the person saved, to mark the control on each. */
export async function savedPostIds(db: Database, userId: string): Promise<string[]> {
  open();
  return withUser(db, userId, async (tx) => (await tx.select({ id: communityPostSaves.postId }).from(communityPostSaves).where(eq(communityPostSaves.userId, userId))).map((row) => row.id));
}

/** Newest saves first, a page at a time: each row is read under its community's own rules. `next` is the offset of the next page, or null. */
export async function listSavedPosts(db: Database, userId: string, offset = 0): Promise<{ items: SavedPost[]; next: number | null }> {
  open();
  const from = Number.isInteger(offset) && offset > 0 ? Math.min(offset, maxSavedPosts) : 0;
  return withUser(db, userId, async (tx) => {
    const saves = await tx.select().from(communityPostSaves).where(eq(communityPostSaves.userId, userId)).orderBy(desc(communityPostSaves.createdAt), desc(communityPostSaves.postId))
      .limit(savedPostsPage + 1).offset(from);
    const items: SavedPost[] = [];
    for (const save of saves.slice(0, savedPostsPage)) {
      const base = { postId: save.postId, savedAt: save.createdAt.toISOString() };
      const post = await readablePost(tx, userId, save.communitySlug, save.postId);
      items.push(post ? { ...base, available: true, ...post, href: `/communities/${save.communitySlug}/posts/${save.postId}` } : { ...base, available: false });
    }
    return { items, next: saves.length > savedPostsPage ? from + savedPostsPage : null };
  });
}
