import { describe, expect, it } from "vitest";
import { platformCharacterCounters } from "../../src/lib/social/characters";
import { fitsEveryThreadNetwork, splitIntoThread } from "../../src/lib/social/thread-split";

const x = (value: string) => platformCharacterCounters.twitter(value).used;

describe("splitIntoThread", () => {
  it("keeps whole sentences together and loses no words", () => {
    const text = Array.from({ length: 12 }, (_, index) => `This is sentence number ${index + 1} of the announcement for our church family.`).join(" ");
    const parts = splitIntoThread(text, ["twitter"])!;
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) { expect(x(part)).toBeLessThanOrEqual(280); expect(part).toMatch(/\.$/); }
    expect(parts.join(" ")).toBe(text);
  });

  it("counts emoji and a link the way the network does, and never cuts the link", () => {
    const link = `https://example.org/events/${"christmas-".repeat(8)}service`;
    const text = `${"🎄".repeat(120)}. Join us at ${link} on Sunday. ${"We will sing together. ".repeat(6)}`.trim();
    const parts = splitIntoThread(text, ["twitter"])!;
    for (const part of parts) expect(x(part)).toBeLessThanOrEqual(280);
    expect(parts.filter((part) => part.includes(link))).toHaveLength(1);
    expect(parts.join(" ").replace(/\s+/g, " ")).toBe(text.replace(/\s+/g, " "));
  });

  it("breaks a long sentence between words, and follows the strictest chosen network", () => {
    const text = "word ".repeat(150).trim();
    const parts = splitIntoThread(text, ["twitter", "threads"])!;
    for (const part of parts) expect(fitsEveryThreadNetwork(part, ["twitter", "threads"])).toBe(true);
    expect(parts.every((part) => /^(word ?)+$/.test(part))).toBe(true);
    // Networks without threads set no limit on a part.
    expect(splitIntoThread(text, ["facebook", "threads"])!.length).toBeLessThan(parts.length);
  });

  it("leaves a short text as one post and refuses more posts than a thread may have", () => {
    expect(splitIntoThread("Short and sweet.", ["twitter"])).toEqual(["Short and sweet."]);
    expect(splitIntoThread("a sentence that goes on. ".repeat(400), ["twitter"])).toBeNull();
  });
});
