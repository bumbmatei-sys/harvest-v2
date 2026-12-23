import { normalizeSocialText, platformCharacterCounters } from "./characters";
import { maxThreadParts, supportsThread, type SocialPlatform } from "./platforms";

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
