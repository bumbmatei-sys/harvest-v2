import { socialMediaMimes } from "./media";
import { platformCharacterCounters, type CharacterCount } from "./characters";
import { destinationOf, destinationText, destinationThread, rootAttachments, threadKey, type ComposerState, type DestinationState, type ThreadPart } from "./composer-state";
import type { ComposerAutoDm } from "./auto-dm-composer";
import { maxThreadParts, supportsThread, type DraftType, type SocialPlatform } from "./platforms";

// State helpers of the phone composer (Harvest Mobile M7). The phone layout keeps the desktop composer's state and server calls; these only say what the
// phone shows (which chip has its own text, what the account line reads, whether the settings icon gets its dot) and apply the tab actions.

/** The open tab: the shared post, or one selected account. */
export type PhoneTab = "shared" | { connectionId: string; platform: SocialPlatform };

/** Platforms whose post needs a title; the same rule as the desktop's "Each platform" panel. */
export const titleRequired = (platform: SocialPlatform) => platform === "youtube" || platform === "reddit" || platform === "pinterest";
/** The title limit shown on the phone counter (YouTube's 100); other platforms use the same field without a counter. */
export const titleLimit = (platform: SocialPlatform) => platform === "youtube" ? 100 : null;

/** True when this platform has its own text (the dot after the chip's glyph). */
export const hasOwnText = (state: ComposerState, platform: SocialPlatform) => destinationOf(state, platform).custom;

/** True when this network has a picture list of its own that differs from the shared one (ticked off on the phone, or left from its own version). */
export const hasOwnMedia = (state: ComposerState, platform: SocialPlatform) => {
  const keys = destinationOf(state, platform).mediaKeys;
  return keys !== null && !sameKeys(keys, state.media);
};
/** The first post's pictures as this network has them: its own picks, else the shared ones. */
export const ownMediaKeys = (state: ComposerState, platform: SocialPlatform) => destinationOf(state, platform).mediaKeys ?? state.media;
/** Changes one network's pictures alone. */
export function setOwnMedia(state: ComposerState, platform: SocialPlatform, change: (keys: string[]) => string[]): ComposerState {
  const own = destinationOf(state, platform);
  const keys = change(ownMediaKeys(state, platform));
  // A list equal to the shared one is no list of its own: a picture added to the shared post later belongs to this network too.
  return { ...state, destinations: { ...state.destinations, [platform]: { ...own, mediaKeys: sameKeys(keys, state.media) ? null : keys } } };
}
/** The files the network's card lists: the shared first post's, and any the network has beyond them. */
export const cardAttachments = (state: ComposerState, platform: SocialPlatform) => [...rootAttachments(state),
  ...ownMediaKeys(state, platform).filter((key) => !state.media.includes(key)).flatMap((key) => state.attachments.filter((item) => item.key === key))];
/** Filled-in shared settings that none of the chosen accounts takes: kept, and said so. */
export function unusedSettings(shared: ComposerState["shared"], applies: { firstComment: boolean; repost: boolean; madeWithAi: boolean; link: boolean; autoDm: boolean }, autoDm?: ComposerAutoDm) {
  const filled = { firstComment: shared.firstCommentOn && shared.firstComment.trim() !== "", repost: shared.repostOn, madeWithAi: shared.madeWithAi, link: shared.linkUrl.trim() !== "",
    autoDm: !!autoDm && (autoDm.on || autoDm.keyword.trim() !== "" || autoDm.reply.trim() !== "") };
  return (Object.keys(filled) as (keyof typeof filled)[]).filter((key) => filled[key] && !applies[key]);
}
/** "Customize": the platform gets its own text, starting from the shared post. */
export function customize(state: ComposerState, platform: SocialPlatform): ComposerState {
  const own = destinationOf(state, platform);
  return { ...state, destinations: { ...state.destinations, [platform]: { ...own, whole: false, custom: true, content: destinationText(state, platform), thread: supportsThread(platform) ? state.thread.map((part) => ({ ...part, key: threadKey() })) : [] } } };
}
/** "Reset to shared": the platform follows the shared post again; its own text and its own pictures are dropped. */
export function resetToShared(state: ComposerState, platform: SocialPlatform): ComposerState {
  const own = destinationOf(state, platform);
  return { ...state, destinations: { ...state.destinations, [platform]: { ...own, whole: false, custom: false, content: "", thread: [], mediaKeys: null } } };
}
/** Undoes "Use the shared text again" for that network alone: what other networks say since then stays. */
export function restoreDestination(state: ComposerState, platform: SocialPlatform, before: DestinationState | undefined): ComposerState {
  const destinations = { ...state.destinations };
  if (before) destinations[platform] = before; else delete destinations[platform];
  return { ...state, destinations };
}
/** Typing on a platform tab: the text stays on that platform (it becomes its own text if it was synced). */
export function editPlatformText(state: ComposerState, platform: SocialPlatform, content: string): ComposerState {
  const own = destinationOf(state, platform);
  const thread = own.custom ? own.thread : customize(state, platform).destinations[platform]!.thread;
  return { ...state, destinations: { ...state.destinations, [platform]: { ...own, whole: false, custom: true, content, thread } } };
}

// Threads (M17, Eden 12, 05, 06): the editor works on every post of a thread, the first included. The first post is the text (shared or the platform's own);
// the others are the thread. `null` is the shared post.
const rootKey = "first";
/** The pictures of the first post on a tab: the post's own, or the ones a network picked. */
const rootKeys = (state: ComposerState, platform: SocialPlatform | null) => (platform && destinationOf(state, platform).mediaKeys) || state.media;
const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((key, index) => key === b[index]);

/** Every post of the thread on a tab, the first included, with stable keys for the editor's rows. */
export function threadParts(state: ComposerState, platform: SocialPlatform | null): ThreadPart[] {
  const root = (text: string): ThreadPart => { const media = rootKeys(state, platform); return { key: rootKey, text, ...(media.length ? { media } : {}) }; };
  if (platform === null) return [root(state.content), ...state.thread];
  const own = destinationOf(state, platform);
  return [root(own.custom ? own.content : state.content), ...destinationThread(state, platform)];
}
/** Writes a tab's posts back: the first becomes the text, the rest the thread. Editing on a platform tab gives that platform its own text. */
export function setThreadParts(state: ComposerState, platform: SocialPlatform | null, parts: readonly ThreadPart[]): ComposerState {
  const [first, ...rest] = parts.length ? parts : [{ key: rootKey, text: "" }];
  const thread = rest.slice(0, maxThreadParts - 1).map((part) => part.key === rootKey ? { ...part, key: threadKey() } : part);
  // Pictures travel with their post: whichever post is first now brings its own.
  const before = rootKeys(state, platform), after = first.media ?? [], moved = !sameKeys(before, after);
  if (platform === null) return { ...state, content: first.text, thread, ...(moved ? { media: [...after] } : {}) };
  const own = destinationOf(state, platform);
  return { ...state, destinations: { ...state.destinations, [platform]: { ...own, custom: true, content: first.text, thread, ...(moved ? { mediaKeys: [...after] } : {}) } } };
}
/** A drag on the thread's handles ends: the post `activeKey` takes the place of the post `overKey` and the posts between shift by one.
 * Null when nothing moves (dropped on itself or outside the list). */
export function reorderThreadParts(parts: readonly ThreadPart[], activeKey: string, overKey: string | null): ThreadPart[] | null {
  if (overKey === null || activeKey === overKey) return null;
  const from = parts.findIndex((part) => part.key === activeKey), to = parts.findIndex((part) => part.key === overKey);
  if (from < 0 || to < 0) return null;
  const next = [...parts];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
/** "Add to thread": a new empty post at the end, up to the limit. */
export function addThreadPart(state: ComposerState, platform: SocialPlatform | null): ComposerState {
  const parts = threadParts(state, platform);
  return parts.length >= maxThreadParts ? state : setThreadParts(state, platform, [...parts, { key: threadKey(), text: "" }]);
}
/** Whether a tab offers threads: posts only, and (on the shared tab) when at least one chosen platform publishes threads. */
export const threadOffered = (type: DraftType, platforms: readonly SocialPlatform[]) => type === "post" && platforms.some(supportsThread);
/** One post's counter on the shared tab: the strictest of the chosen thread platforms (the one closest to its limit). */
export function threadPartCount(text: string, platforms: readonly SocialPlatform[], type: DraftType, media: "none" | "image" | "video"): CharacterCount {
  const counts = [...new Set(platforms.filter(supportsThread))].map((platform) => platformCharacterCounters[platform](text, { type, media }));
  const share = (count: CharacterCount) => count.limit ? count.used / count.limit : 0;
  return counts.reduce<CharacterCount | null>((worst, count) => !worst || share(count) > share(worst) ? count : worst, null)
    ?? { used: Array.from(text).length, limit: null, remaining: null, rule: "unavailable" };
}

/** The account line under the author: the first two platform names and how many more, or nothing chosen yet. */
export function accountLine(platforms: readonly string[]): { kind: "none" } | { kind: "list"; first: string; second?: string; more: number } {
  const names = [...new Set(platforms)];
  if (names.length === 0) return { kind: "none" };
  return { kind: "list", first: names[0], ...(names[1] ? { second: names[1] } : {}), more: Math.max(0, names.length - 2) };
}

/** The dot on the settings icon: something is set on the post settings page. */
export function settingsInUse(state: ComposerState, autoDm: ComposerAutoDm) {
  const shared = state.shared;
  return shared.firstCommentOn || shared.repostOn || shared.madeWithAi || shared.linkUrl.trim() !== "" || autoDm.on
    || Object.values(state.destinations).some((own) => own && (own.options.title.trim() !== "" || own.options.tiktokPrivacy !== "" || own.options.tiktokConfirmed));
}

const notPickable = new Set(["application/x-subrip", "text/vtt", "text/plain", "application/zip"]);
const pickable = socialMediaMimes.filter((mime) => !notPickable.has(mime));
/** The attachment menu's file pickers: photos and videos, PDF (only when the media rules accept it) and every accepted file. */
export const attachAccept = {
  media: pickable.filter((mime) => mime.startsWith("image/") || mime.startsWith("video/")).join(","),
  pdf: pickable.includes("application/pdf") ? "application/pdf" : null,
  files: pickable.join(","),
} as const;
