import { z } from "zod";
import { normalizeSocialText } from "./characters";
import { draftTypes, maxThreadParts, socialPlatforms, supportsThread, type SocialPlatform } from "./platforms";

export const storedText = (max: number) => z.string().max(max).refine(value => !value.includes("\u0000") && value.isWellFormed(), "INVALID_TEXT");
const attachment = z.object({ fileId: z.uuid(), altText: storedText(1000).optional() }).strict();
export const publishOptionsInput = z.object({
  title: storedText(300).optional(),
  firstComment: storedText(8000).optional(),
  madeWithAi: z.boolean().optional(),
  linkUrl: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  boardId: z.string().regex(/^[\w-]{1,100}$/).optional(),
  subreddit: z.string().regex(/^[\w]{2,21}$/).optional(),
  channelId: z.string().regex(/^\d{1,30}$/).optional(),
  format: z.enum(["reel", "short"]).optional(),
  tiktok: z.object({
    privacy: z.enum(["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"]),
    confirmedPreview: z.literal(true), consent: z.literal(true),
  }).strict().optional(),
  subtitles: z.array(z.object({ fileId: z.uuid(), language: z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/) }).strict()).max(10)
    .refine(tracks => new Set(tracks.map(track => track.language)).size === tracks.length).optional(),
  coverFileId: z.uuid().optional(),
  coverTimeMs: z.number().int().nonnegative().max(86_400_000).optional(),
  repost: z.object({
    intervalDays: z.number().int().min(7).max(365),
    stop: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("count"), copies: z.number().int().min(1).max(52) }).strict(),
      z.object({ kind: z.literal("date"), until: z.iso.datetime({ offset: true }) }).strict(),
    ]),
  }).strict().optional(),
}).strict();
const content = storedText(100_000).transform(normalizeSocialText);
const media = z.array(attachment).max(35).refine(items => new Set(items.map(item => item.fileId)).size === items.length);
const threadText = storedText(25_000).transform(normalizeSocialText);
/**
 * One post after the first in a thread. A post without pictures is stored as its text alone (the shape of every draft and delivery made before pictures
 * per post), so both shapes are read everywhere: use `partText` and `partMedia`.
 */
const threadPost = z.union([threadText, z.object({ text: threadText, media: media.optional() }).strict()
  .transform(part => part.media?.length ? { text: part.text, media: part.media } : part.text)]);
/** The posts after the first in a thread, in order. The first post is the content. */
const thread = z.array(threadPost).min(1).max(maxThreadParts - 1);
const variant = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("same"), wholeThread: z.literal(true).optional(), options: publishOptionsInput.optional() }).strict(),
  z.object({ mode: z.literal("custom"), wholeThread: z.literal(true).optional(), content: content.optional(), thread: thread.optional(), media: media.optional(), options: publishOptionsInput.optional() }).strict()
    .refine(value => value.thread === undefined || value.content !== undefined, "THREAD_NEEDS_CONTENT"),
]);
/**
 * What the editor keeps so that a draft reopens as it was left, and nothing typed is lost: the option rows as written (also when off, or when no chosen
 * account takes them), each network's own settings, and the comment-keyword message. Sending never reads it; what goes out is in the variants.
 */
const kept = z.object({
  shared: z.object({
    firstCommentOn: z.boolean(), firstComment: storedText(8000), madeWithAi: z.boolean(), linkUrl: storedText(2000),
    repostOn: z.boolean(), repostDays: storedText(20), stopKind: z.enum(["count", "date"]), stopCopies: storedText(20), stopUntil: storedText(40),
  }).strict().optional(),
  destinations: z.partialRecord(z.enum(socialPlatforms), z.object({
    title: storedText(1000), subreddit: storedText(100), boardId: storedText(200), channelId: storedText(100), format: z.enum(["", "reel", "short"]),
    tiktokPrivacy: z.enum(["", "PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"]), firstComment: storedText(8000).nullable().optional(),
  }).strict()).optional(),
  autoDm: z.object({ on: z.boolean(), keyword: storedText(500), reply: storedText(10_000) }).strict().optional(),
  /** A time picked on the When row and not yet used: shown again, and only ever used when the person presses Schedule. */
  when: z.object({ scheduledFor: z.iso.datetime({ offset: true }), timezone: storedText(100) }).strict().optional(),
}).strict();
export const composerInput = z.object({
  type: z.enum(draftTypes),
  content,
  thread: thread.optional(),
  media: media.default([]),
  connectionIds: z.array(z.uuid()).max(50).refine(ids => new Set(ids).size === ids.length),
  variants: z.partialRecord(z.enum(socialPlatforms), variant).default({}),
  kept: kept.optional(),
}).strict().refine(input => new TextEncoder().encode(JSON.stringify(input)).length <= 1_000_000, "DRAFT_TOO_LARGE");

export type ComposerInput = z.infer<typeof composerInput>;
/** A whole thread as one text, for a network without threads. */
export const joinThread = (content: string, thread: readonly string[] = []) => [content, ...thread].map(part => part.trim()).filter(Boolean).join("\n\n");
/** The text one network gets: its own, else the whole thread when that was chosen for a network without threads, else the shared post. */
export function contentFor(input: Pick<ComposerInput, "content" | "thread" | "variants">, platform: SocialPlatform): string {
  const variant = input.variants[platform];
  if (variant?.mode === "custom" && variant.content !== undefined) return variant.content;
  return variant?.wholeThread && !supportsThread(platform) ? joinThread(input.content, input.thread?.map(partText)) : input.content;
}
export type ComposerAttachment = z.infer<typeof attachment>;
export type ComposerOptions = z.infer<typeof publishOptionsInput>;
export type ThreadPost = z.infer<typeof threadPost>;
export const partText = (part: ThreadPost) => typeof part === "string" ? part : part.text;
export const partMedia = (part: ThreadPost): ComposerAttachment[] => typeof part === "string" ? [] : part.media ?? [];
/** `thread`: the posts after the first, published as one thread with it (thread platforms only). */
export type DeliveryPayload = { type: ComposerInput["type"]; media: ComposerAttachment[]; options?: ComposerOptions; thread?: ThreadPost[] };
export type WeeklySlot = { day: number; time: string };
