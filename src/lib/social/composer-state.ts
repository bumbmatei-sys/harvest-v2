import { platformCharacterCounters, type CharacterCount } from "./characters";
import { joinThread, partMedia, partText, type ComposerAttachment, type ComposerInput, type ComposerOptions, type ThreadPost } from "./composer";
import { mediaKind, mediaRulesFor, type MediaKind } from "./media";
import type { ConnectionView } from "./api";
import { supportsThread, type DraftType, type SocialPlatform } from "./platforms";

/** An attachment in the composer. Only `ready` files go to the server: a file that is still uploading or was quarantined is never sent. */
export type Attachment = {
  key: string; fileId: string | null; name: string; mime: string; size: number; kind: MediaKind;
  width?: number; height?: number; durationMs?: number; previewUrl: string | null; altText: string;
  phase: "hashing" | "uploading" | "verifying" | "ready" | "failed" | "quarantined"; progress: number; error: string | null;
};
/** The option rows of the main page: each applies to every selected account that supports it (the platforms that do not are named on the row). */
export type SharedOptions = {
  firstCommentOn: boolean; firstComment: string; madeWithAi: boolean; linkUrl: string;
  repostOn: boolean; repostDays: string; stopKind: "count" | "date"; stopCopies: string; stopUntil: string;
};
export const emptyShared = (): SharedOptions => ({ firstCommentOn: false, firstComment: "", madeWithAi: false, linkUrl: "", repostOn: false, repostDays: "30", stopKind: "count", stopCopies: "3", stopUntil: "" });
/** Settings that belong to one platform and live in its "Each platform" panel. */
export type DestinationOptions = {
  format: "" | "reel" | "short"; title: string; subreddit: string; boardId: string; channelId: string;
  /** This network's own first comment; null follows the shared one. */ firstComment: string | null;
  tiktokPrivacy: "PUBLIC_TO_EVERYONE" | "MUTUAL_FOLLOW_FRIENDS" | "FOLLOWER_OF_CREATOR" | "SELF_ONLY" | ""; tiktokConfirmed: boolean;
  coverTimeMs: number | null; coverFileId: string | null;
};
/** A post after the first in a thread, with the keys of its own pictures; the key only keeps the editor's rows stable. */
export type ThreadPart = { key: string; text: string; media?: string[] };
export const threadKey = () => globalThis.crypto.randomUUID();
export type DestinationState = { custom: boolean; content: string; /** Its own thread after its own first post (used while `custom`). */ thread: ThreadPart[]; /** null: the first post's pictures, as they are. */ mediaKeys: string[] | null; /** A network without threads gets the whole thread as one post (while it has no own text). */ whole?: boolean; options: DestinationOptions };
export type ComposerState = {
  type: DraftType; content: string; /** The shared thread after the first post; only thread platforms publish it. */ thread: ThreadPart[]; connectionIds: string[];
  /** Every file of this post. Which post shows one is said by keys alone: `media` for the first post, `media` on each thread post. */ attachments: Attachment[];
  /** The first post's pictures, in order. */ media: string[]; shared: SharedOptions;
  /** Per platform, as the draft API keys its variants. */
  destinations: Partial<Record<SocialPlatform, DestinationState>>;
};
export const emptyOptions = (): DestinationOptions => ({
  format: "", title: "", subreddit: "", boardId: "", channelId: "", firstComment: null, tiktokPrivacy: "", tiktokConfirmed: false, coverTimeMs: null, coverFileId: null,
});
export const emptyDestination = (): DestinationState => ({ custom: false, content: "", thread: [], mediaKeys: null, options: emptyOptions() });
export const emptyComposer = (type: DraftType = "post"): ComposerState => ({ type, content: "", thread: [], connectionIds: [], attachments: [], media: [], shared: emptyShared(), destinations: {} });

export const destinationOf = (state: ComposerState, platform: SocialPlatform): DestinationState => state.destinations[platform] ?? emptyDestination();
export const destinationText = (state: ComposerState, platform: SocialPlatform) => { const own = destinationOf(state, platform);
  return own.custom ? own.content : own.whole && !supportsThread(platform) ? joinThread(state.content, state.thread.map(part => part.text)) : state.content; };
/** The thread after the first post that this platform publishes: its own when it has its own text, else the shared one (thread platforms only). */
export const destinationThread = (state: ComposerState, platform: SocialPlatform): ThreadPart[] => {
  const own = destinationOf(state, platform);
  return own.custom ? own.thread : supportsThread(platform) ? state.thread : [];
};
export const destinationMedia = (state: ComposerState, platform: SocialPlatform) => {
  const keys = destinationOf(state, platform).mediaKeys;
  // A network that chose its own pictures has them in its own order.
  return filesFor(state, keys ?? state.media).filter(item => item.phase === "ready");
};
const filesFor = (state: { attachments: readonly Attachment[] }, keys: readonly string[]) => keys.flatMap(key => state.attachments.filter(item => item.key === key));
/** The post's own pictures (the first post of a thread), in every phase. */
export const rootAttachments = (state: Pick<ComposerState, "attachments" | "media">) => filesFor(state, state.media);
/** A thread post's own pictures, in its order. */
export const partAttachments = (state: { attachments: readonly Attachment[] }, part: ThreadPart) => filesFor(state, part.media ?? []);
/** Every file some post still shows, in any version. */
export function usedKeys(state: ComposerState): Set<string> {
  const own = Object.values(state.destinations).flatMap(entry => entry ? [...(entry.mediaKeys ?? []), ...entry.thread.flatMap(part => part.media ?? [])] : []);
  return new Set([...state.media, ...state.thread.flatMap(part => part.media ?? []), ...own]);
}
/** The first post loses a picture, for the shared post and for every network's pick of it; other posts keep theirs. */
export function removeFromPost(state: ComposerState, key: string): ComposerState {
  return { ...state, media: state.media.filter(entry => entry !== key), destinations: Object.fromEntries(Object.entries(state.destinations).map(([platform, own]) =>
    [platform, own && (own.mediaKeys ? { ...own, mediaKeys: own.mediaKeys.filter(entry => entry !== key) } : own)])) };
}
/** A network's pick after one picture is ticked or unticked: a picture ticked again goes back to its old place; null once it matches the post again. */
export function tickMedia(held: readonly string[] | null, shared: readonly string[], key: string, taken: boolean): string[] | null {
  const keys = [...(held ?? shared)].filter(entry => entry !== key);
  if (taken) {
    const place = shared.indexOf(key), before = keys.findIndex(entry => shared.indexOf(entry) > place);
    keys.splice(before < 0 ? keys.length : before, 0, key);
  }
  return keys.length === shared.length && keys.every((entry, index) => entry === shared[index]) ? null : keys;
}
export const mediaMode = (items: readonly Pick<Attachment, "kind">[]) => items.some(item => item.kind === "video") ? "video" as const : items.length ? "image" as const : "none" as const;

/** The ring for one account: the shared per-platform counter, nothing else. */
export function ringFor(state: ComposerState, platform: SocialPlatform): CharacterCount {
  return platformCharacterCounters[platform](destinationText(state, platform), { type: state.type, media: mediaMode(destinationMedia(state, platform)) });
}
/** 0..1 share of the limit used; 0 when the limit is unknown. */
export const ringShare = (count: CharacterCount) => count.limit ? Math.min(1, count.used / count.limit) : 0;
export type RingTone = "ok" | "near" | "over" | "unknown";
export function ringTone(count: CharacterCount): RingTone {
  if (count.limit === null) return "unknown";
  if (count.used > count.limit) return "over";
  return count.limit > 0 && count.used / count.limit >= 0.85 ? "near" : "ok";
}

const hasText = (value: string) => value.trim().length > 0;
type Caps = Pick<ConnectionView, "platform" | "capabilities">;
/** Which shared option rows a platform takes, mirroring the server's rules so the row never sends something the destination would refuse. */
export function sharedSupport(connection: Caps, type: DraftType, mode: "none" | "image" | "video") {
  const caps = connection.capabilities, post = type === "post", platform = connection.platform;
  return {
    firstComment: post && caps.firstComment !== "unavailable",
    repost: post && caps.repost !== "unavailable",
    madeWithAi: post && caps.madeWithAi !== "unavailable" && !((platform === "twitter" || platform === "tiktok") && mode === "none") && !(platform === "tiktok" && mode !== "video"),
    link: post && caps.link === "target",
  };
}
export function buildOptions(connection: Caps, type: DraftType, shared: SharedOptions, raw: DestinationOptions, mode: "none" | "image" | "video"): ComposerOptions | undefined {
  const options: ComposerOptions = {}, platform = connection.platform, support = sharedSupport(connection, type, mode);
  if (hasText(raw.title)) options.title = raw.title.trim();
  const comment = hasText(raw.firstComment ?? "") ? raw.firstComment! : shared.firstCommentOn ? shared.firstComment : "";
  if (support.firstComment && hasText(comment)) options.firstComment = comment;
  if (support.madeWithAi && shared.madeWithAi) options.madeWithAi = true;
  if (support.link && hasText(shared.linkUrl)) options.linkUrl = shared.linkUrl.trim();
  if (raw.format) options.format = raw.format;
  if (hasText(raw.subreddit)) options.subreddit = raw.subreddit.trim();
  if (hasText(raw.boardId)) options.boardId = raw.boardId.trim();
  if (hasText(raw.channelId)) options.channelId = raw.channelId.trim();
  if (support.repost && shared.repostOn) {
    options.repost = { intervalDays: Number(shared.repostDays), stop: shared.stopKind === "count" ? { kind: "count", copies: Number(shared.stopCopies) } : { kind: "date", until: shared.stopUntil ? new Date(shared.stopUntil).toISOString() : "" } };
  }
  if (platform === "tiktok" && raw.tiktokPrivacy && raw.tiktokConfirmed) options.tiktok = { privacy: raw.tiktokPrivacy, confirmedPreview: true, consent: true };
  if (mode === "video" && raw.coverTimeMs !== null) options.coverTimeMs = raw.coverTimeMs;
  if (raw.coverFileId) options.coverFileId = raw.coverFileId;
  return Object.keys(options).length ? options : undefined;
}

/** The draft document for the server: ready attachments only, per-platform variants only where the person changed something. */
/**
 * The draft for the server. The rule: it holds everything the person wrote, also what the chosen accounts will not receive (a thread with no thread
 * network on, a switched-off network's own words, an option that is off). Leaving out happens only when sending, on the server, per destination.
 */
export function buildDocument(state: ComposerState, connections: readonly (Caps & { id: string })[], autoDm?: { on: boolean; keyword: string; reply: string }, when?: NonNullable<ComposerInput["kept"]>["when"]): ComposerInput {
  const media = (items: readonly Attachment[]) => items.flatMap(item => item.fileId ? [{ fileId: item.fileId, ...(item.altText.trim() ? { altText: item.altText.trim() } : {}) }] : []);
  const chosen = connections.filter(connection => state.connectionIds.includes(connection.id));
  const platforms = [...new Set(chosen.map(connection => connection.platform))];
  const posts = (thread: readonly ThreadPart[]): ThreadPost[] => thread.map(part => { const own = media(partAttachments(state, part).filter(item => item.phase === "ready")); return own.length ? { text: part.text, media: own } : part.text; });
  const variants: ComposerInput["variants"] = {};
  const written = Object.keys(state.destinations) as SocialPlatform[];
  for (const platform of new Set([...platforms, ...written])) {
    const own = destinationOf(state, platform), items = destinationMedia(state, platform), connection = chosen.find(entry => entry.platform === platform);
    // A network that is switched off keeps its words and pictures; only a chosen one gets the options it takes.
    const options = connection ? buildOptions(connection, state.type, state.shared, own.options, mediaMode(items))
      : own.options.coverFileId || own.options.coverTimeMs !== null ? { ...(own.options.coverFileId ? { coverFileId: own.options.coverFileId } : {}), ...(own.options.coverTimeMs !== null ? { coverTimeMs: own.options.coverTimeMs } : {}) } : undefined;
    const customMedia = own.mediaKeys !== null;
    const ownThread = own.custom && own.thread.length ? { thread: posts(own.thread) } : {};
    const whole = !own.custom && own.whole && !supportsThread(platform) ? { wholeThread: true as const } : {};
    if (own.custom || customMedia) variants[platform] = { mode: "custom", ...whole, ...(own.custom ? { content: own.content, ...ownThread } : {}), ...(customMedia ? { media: media(items) } : {}), ...(options ? { options } : {}) };
    else if (options || whole.wholeThread) variants[platform] = { mode: "same", ...whole, ...(options ? { options } : {}) };
  }
  const thread = state.thread.length ? { thread: posts(state.thread) } : {};
  const kept = keptFrom(state, written, autoDm, when);
  return { type: state.type, content: state.content, ...thread, media: media(rootAttachments(state).filter(item => item.phase === "ready")), connectionIds: state.connectionIds, variants, ...(kept ? { kept } : {}) };
}
function keptFrom(state: ComposerState, written: readonly SocialPlatform[], autoDm?: { on: boolean; keyword: string; reply: string }, when?: NonNullable<ComposerInput["kept"]>["when"]): ComposerInput["kept"] {
  const destinations = written.flatMap(platform => {
    const { title, subreddit, boardId, channelId, format, tiktokPrivacy, firstComment } = destinationOf(state, platform).options;
    return title || subreddit || boardId || channelId || format || tiktokPrivacy || firstComment ? [[platform, { title, subreddit, boardId, channelId, format, tiktokPrivacy, firstComment }] as const] : [];
  });
  const shared = JSON.stringify(state.shared) !== JSON.stringify(emptyShared()), dm = !!autoDm && (autoDm.on || !!autoDm.keyword || !!autoDm.reply);
  if (!shared && !destinations.length && !dm && !when) return undefined;
  return { ...(when ? { when } : {}), ...(shared ? { shared: state.shared } : {}), ...(destinations.length ? { destinations: Object.fromEntries(destinations) } : {}),
    ...(dm ? { autoDm: { on: autoDm!.on, keyword: autoDm!.keyword, reply: autoDm!.reply } } : {}) };
}

/** Whether the post can be sent for review: text or media, at least one destination, and nothing still uploading. */
export const uploading = (state: ComposerState) => { const used = usedKeys(state); return state.attachments.some(item => used.has(item.key) && (item.phase === "hashing" || item.phase === "uploading" || item.phase === "verifying")); };

/** What a destination's media rules say about the number of items, for "3 / 4" style counters. */
export function itemLimit(connection: Pick<ConnectionView, "mediaCapabilities">, type: DraftType, format: DestinationOptions["format"]) {
  const rules = type === "story" ? connection.mediaCapabilities.story : type === "article" ? connection.mediaCapabilities.article
    : format === "reel" ? connection.mediaCapabilities.reel : format === "short" ? connection.mediaCapabilities.short : connection.mediaCapabilities.post;
  return rules ? rules.maxItems : null;
}
export { mediaKind, mediaRulesFor };

/**
 * Restores the editor from a stored document. Attachments come back as placeholders: the draft stores file ids only, and `showDraftFiles` fills in
 * what the files are once they are read.
 */
export function stateFromDocument(document: ComposerInput, connections: readonly (Caps & { id: string })[] = []): ComposerState {
  const attachments: Attachment[] = [];
  const restore = (item: ComposerAttachment) => {
    if (!attachments.some(held => held.key === item.fileId)) attachments.push({ key: item.fileId, fileId: item.fileId, name: `Attachment ${attachments.length + 1}`, mime: "application/octet-stream", size: 0, kind: "document",
      previewUrl: null, altText: item.altText ?? "", phase: "ready", progress: 100, error: null });
    return item.fileId;
  };
  const first = document.media.map(restore);
  const parts = (posts: readonly ThreadPost[] | undefined): ThreadPart[] => (posts ?? []).map(post => ({ key: threadKey(), text: partText(post),
    ...(partMedia(post).length ? { media: partMedia(post).map(restore) } : {}) }));
  const state: ComposerState = { ...emptyComposer(document.type), content: document.content, thread: parts(document.thread), media: first, connectionIds: [...document.connectionIds] };
  const variants = Object.entries(document.variants) as [SocialPlatform, NonNullable<ComposerInput["variants"][SocialPlatform]>][];
  // One first comment on every chosen network that takes one is the shared comment; anything else stays on the networks that have it.
  const taking = [...new Set(connections.filter(connection => document.connectionIds.includes(connection.id) && connection.capabilities.firstComment !== "unavailable").map(connection => connection.platform))];
  const comments = variants.flatMap(([, variant]) => variant.options?.firstComment ? [variant.options.firstComment] : []);
  // What the editor kept says which comments are a network's own; only a draft without it is read from what each network is sent.
  const written = !!(document.kept?.shared || document.kept?.destinations);
  const sharedComment = !written && comments.length && new Set(comments).size === 1 && taking.every(platform => document.variants[platform]?.options?.firstComment) ? comments[0] : null;
  if (sharedComment !== null) { state.shared.firstCommentOn = true; state.shared.firstComment = sharedComment; }
  for (const [platform, variant] of variants) {
    const options = emptyOptions(), source = variant.options;
    if (source) {
      options.title = source.title ?? ""; options.format = source.format ?? ""; options.subreddit = source.subreddit ?? ""; options.boardId = source.boardId ?? ""; options.channelId = source.channelId ?? "";
      options.coverTimeMs = source.coverTimeMs ?? null; options.coverFileId = source.coverFileId ?? null;
      if (source.firstComment && !written && sharedComment === null) options.firstComment = source.firstComment;
      if (source.madeWithAi) state.shared.madeWithAi = true;
      if (source.linkUrl) state.shared.linkUrl = source.linkUrl;
      if (source.repost) { state.shared.repostOn = true; state.shared.repostDays = String(source.repost.intervalDays);
        if (source.repost.stop.kind === "count") { state.shared.stopKind = "count"; state.shared.stopCopies = String(source.repost.stop.copies); } else { state.shared.stopKind = "date"; state.shared.stopUntil = source.repost.stop.until.slice(0, 10); } }
      if (source.tiktok) options.tiktokPrivacy = source.tiktok.privacy; // the confirmation is never restored: it is given again before each send
    }
    state.destinations[platform] = variant.mode === "custom"
      ? { custom: variant.content !== undefined, content: variant.content ?? "", thread: parts(variant.thread), mediaKeys: variant.media ? variant.media.map(restore) : null, options, ...(variant.wholeThread ? { whole: true } : {}) }
      : { ...emptyDestination(), options, ...(variant.wholeThread ? { whole: true } : {}) };
  }
  state.attachments = attachments;
  // What the editor kept wins over what can be worked out from the variants: it is exactly what was written.
  if (document.kept?.shared) state.shared = { ...document.kept.shared };
  for (const [platform, options] of Object.entries(document.kept?.destinations ?? {}) as [SocialPlatform, NonNullable<NonNullable<ComposerInput["kept"]>["destinations"]>[SocialPlatform]][]) {
    const own = destinationOf(state, platform);
    state.destinations[platform] = { ...own, options: { ...own.options, ...options } };
  }
  return state;
}

/** A reopened draft's files get their name, type and picture. One that was not sent back (it is gone) stays the plain placeholder. */
export function showDraftFiles(state: ComposerState, found: readonly { id: string; name: string; mime: string; size: number; url: string; width?: number; height?: number; durationMs?: number }[]): ComposerState {
  const byId = new Map(found.map((file) => [file.id, file]));
  return { ...state, attachments: state.attachments.map((item) => {
    const file = item.previewUrl === null && item.fileId ? byId.get(item.fileId) : undefined;
    return file ? { ...item, name: file.name, mime: file.mime, size: file.size, kind: mediaKind(file.mime), previewUrl: file.url,
      width: file.width, height: file.height, durationMs: file.durationMs } : item;
  }) };
}
