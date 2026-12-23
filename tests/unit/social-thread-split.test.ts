import { describe, expect, it } from "vitest";
import { platformCharacterCounters } from "../../src/lib/social/characters";
import { fitsEveryThreadNetwork, splitIntoThread, applyThread, getsWhole, strictestOver, wholeFor } from "../../src/lib/social/thread-split";
import { buildDocument, emptyComposer } from "../../src/lib/social/composer-state";
import { customize, editPlatformText, resetToShared } from "../../src/lib/social/phone-composer";
import { platformCapabilities } from "../../src/lib/social/platforms";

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

const account = (id: string, platform: "twitter" | "facebook" | "threads") => ({ id, platform, capabilities: platformCapabilities[platform] });
const ids = { x: "00000000-0000-4000-8000-000000000001", facebook: "00000000-0000-4000-8000-000000000002" };

describe("one post, several networks", () => {
  const text = "We gather on Sunday at ten. ".repeat(14).trim();
  const state = { ...emptyComposer(), content: text, connectionIds: [ids.x, ids.facebook] };

  it("names the strictest network the shared text is over on", () => {
    expect(strictestOver(state, ["facebook", "twitter"])).toMatchObject({ platform: "twitter" });
    expect(strictestOver(state, ["facebook"])).toBeNull();
  });

  it("sends the thread to a network with threads, and the first part or everything to one without", () => {
    const threaded = applyThread(state, splitIntoThread(text, ["twitter"])!);
    const accounts = [account(ids.x, "twitter"), account(ids.facebook, "facebook")];
    const first = buildDocument(threaded, accounts);
    expect(first.thread!.length).toBeGreaterThan(0);
    expect(first.variants.facebook).toBeUndefined();
    const whole = wholeFor(threaded, "facebook")!;
    const chosen = { ...threaded, destinations: { facebook: { ...customize(threaded, "facebook").destinations.facebook!, content: whole, thread: [] } } };
    expect(getsWhole(chosen, "facebook")).toBe(true);
    expect(buildDocument(chosen, accounts).variants.facebook).toMatchObject({ mode: "custom", content: whole });
    expect(buildDocument(chosen, accounts).content).toBe(threaded.content);
  });

  it("never overwrites a network's own text when the shared text changes", () => {
    const own = editPlatformText(state, "facebook", "Just for Facebook.");
    const changed = { ...own, content: "A new shared text." };
    expect(buildDocument(changed, [account(ids.facebook, "facebook")]).variants.facebook).toMatchObject({ content: "Just for Facebook." });
    expect(buildDocument(resetToShared(changed, "facebook"), [account(ids.facebook, "facebook")]).variants.facebook).toBeUndefined();
  });
});
