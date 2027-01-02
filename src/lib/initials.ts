// The one way to take a name's first letters. A character is a whole one as a person reads it (an emoji with its modifiers, a letter with its marks):
// cutting a name by code unit leaves half a character, which the server and the browser write differently and the page fails to hydrate.
const graphemes = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** The first whole character of a text, or "". */
export function firstCharacter(text: string) {
  if (!graphemes) return Array.from(text)[0] ?? "";
  return graphemes.segment(text)[Symbol.iterator]().next().value?.segment ?? "";
}

/** The first character of each of a name's first `words` words, in capitals; `fallback` when the name has none. */
export function initials(name: string, words = 2, fallback = "") {
  // A capital can be longer than its letter ("ß" becomes "SS"): one mark stays one character.
  return name.trim().split(/\s+/).filter(Boolean).slice(0, words).map((word) => firstCharacter(firstCharacter(word).toUpperCase())).join("") || fallback;
}
