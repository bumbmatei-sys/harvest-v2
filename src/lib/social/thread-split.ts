import { normalizeSocialText, platformCharacterCounters } from "./characters";
import { maxThreadParts, supportsThread, type SocialPlatform } from "./platforms";
import { destinationText, destinationThread, mediaMode, destinationMedia, threadKey, type ComposerState } from "./composer-state";

/** Whether one post of a thread fits every chosen network that publishes threads (and the byte limit Bluesky also has). */
export function fitsEveryThreadNetwork(text: string, platforms: readonly SocialPlatform[]) {
  return platforms.filter(supportsThread).every((platform) => {
    const count = platformCharacterCounters[platform](text, { type: "post", media: "none" });
    if (count.remaining !== null && count.remaining < 0) return false;
    return platform !== "bluesky" || new TextEncoder().encode(text).length <= 3000;
  });
}

const sentences = (text: string) => Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(text), ({ segment }) => segment);
const words = (text: string) => text.match(/\S+\s*/gu) ?? [];
const letters = (text: string) => Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text), ({ segment }) => segment);

/**
 * "Split into a thread": whole sentences are kept together as far as they fit; a sentence longer than one post breaks between words, and only a
 * single word too long for a post (never a link that fits) breaks between characters. Null when it would need more posts than a thread may have.
 */
export function splitIntoThread(text: string, platforms: readonly SocialPlatform[]): string[] | null {
  const source = normalizeSocialText(text).trim(), fits = (value: string) => fitsEveryThreadNetwork(value.trim(), platforms);
  const parts: string[] = [];
  let current = "";
  const close = () => { if (current.trim()) parts.push(current.trim()); current = ""; };
  const add = (piece: string, smaller: ((value: string) => string[])[]) => {
    if (fits(current + piece)) { current += piece; return; }
    close();
    if (fits(piece)) { current = piece; return; }
    const [split, ...rest] = smaller;
    if (!split) { current = piece; return; }
    for (const bit of split(piece)) add(bit, rest);
  };
  for (const sentence of sentences(source)) add(sentence, [words, letters]);
  close();
  return parts.length <= maxThreadParts ? parts : null;
}

/** The chosen network the shared post is furthest over on, or null when it fits them all. Networks with their own text are judged on their own tab. */
export function strictestOver(state: ComposerState, platforms: readonly SocialPlatform[]): { platform: SocialPlatform; over: number } | null {
  let worst: { platform: SocialPlatform; over: number } | null = null;
  for (const platform of platforms) {
    const count = platformCharacterCounters[platform](destinationText(state, platform), { type: state.type, media: mediaMode(destinationMedia(state, platform)) });
    const over = count.remaining === null ? 0 : -count.remaining;
    if (over > 0 && (!worst || over > worst.over)) worst = { platform, over };
  }
  return worst;
}

/** The shared post becomes these posts of a thread. Networks with their own text are not touched. */
export const applyThread = (state: ComposerState, parts: readonly string[]): ComposerState =>
  ({ ...state, content: parts[0] ?? "", thread: parts.slice(1).map((text) => ({ key: threadKey(), text })) });

/** The whole shared thread as one text, for a network without threads; null when it does not fit there. */
export function wholeFor(state: ComposerState, platform: SocialPlatform): string | null {
  const text = [state.content, ...state.thread.map((part) => part.text)].map((part) => part.trim()).filter(Boolean).join("\n\n");
  const count = platformCharacterCounters[platform](text, { type: state.type, media: mediaMode(destinationMedia(state, platform)) });
  return count.remaining !== null && count.remaining < 0 ? null : text;
}
/** Whether a network without threads currently receives everything (as its own text) rather than the first part. */
export const getsWhole = (state: ComposerState, platform: SocialPlatform) => !destinationThread(state, platform).length && state.thread.length > 0 && destinationText(state, platform) === wholeFor(state, platform);
