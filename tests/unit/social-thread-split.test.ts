import { describe, expect, it } from "vitest";
import { platformCharacterCounters } from "../../src/lib/social/characters";
import { fitsEveryThreadNetwork, splitIntoThread, applyThread, chooseWhole, cutsLink, getsWhole, strictestOver, undoSplit, wholeFor } from "../../src/lib/social/thread-split";
import { buildDocument, destinationText, emptyComposer, stateFromDocument } from "../../src/lib/social/composer-state";
import { composerInput, contentFor } from "../../src/lib/social/composer";
import { editPlatformText, resetToShared, restoreDestination } from "../../src/lib/social/phone-composer";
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
    const chosen = chooseWhole(threaded, "facebook", true);
    expect(getsWhole(chosen, "facebook")).toBe(true);
    // The choice is stored, not the text: it follows the thread as it is now, on screen and in what is sent.
    const changed = { ...chosen, thread: chosen.thread.map((part, index) => index === 0 ? { ...part, text: "Changed second part." } : part) };
    const sent = buildDocument(changed, accounts);
    expect(sent.variants.facebook).toEqual({ mode: "same", wholeThread: true });
    expect(contentFor(sent, "facebook")).toBe(wholeFor(changed, "facebook"));
    expect(contentFor(sent, "facebook")).toContain("Changed second part.");
    expect(destinationText(changed, "facebook")).toBe(contentFor(sent, "facebook"));
    expect(contentFor(sent, "twitter")).toBe(changed.content);
    // Restored from the stored draft it is still the choice.
    expect(getsWhole(stateFromDocument(composerInput.parse(sent)), "facebook")).toBe(true);
    // Only Facebook chosen: the thread is still kept for it.
    expect(buildDocument({ ...changed, connectionIds: [ids.facebook] }, accounts).thread).toHaveLength(changed.thread.length);
    // Edited by hand it is Facebook's own text.
    const own = editPlatformText(changed, "facebook", "By hand.");
    expect(getsWhole(own, "facebook")).toBe(false);
    expect(buildDocument(own, accounts).variants.facebook).toEqual({ mode: "custom", content: "By hand." });
  });

  it("undoes a split without taking back what was added since", () => {
    const split = applyThread(state, splitIntoThread(text, ["twitter"])!);
    const later = { ...split, connectionIds: [...split.connectionIds, "added-later"], attachments: [{ key: "photo" } as never] };
    const undone = undoSplit(later, state);
    expect(undone.content).toBe(text);
    expect(undone.thread).toEqual([]);
    expect(undone.connectionIds).toContain("added-later");
    expect(undone.attachments).toHaveLength(1);
  });

  it("undoes \"Use the shared text again\" for that network only", () => {
    const own = editPlatformText(editPlatformText(state, "facebook", "F"), "twitter", "X one");
    const before = own.destinations.facebook;
    const later = editPlatformText(resetToShared(own, "facebook"), "twitter", "X two");
    const back = restoreDestination(later, "facebook", before);
    expect(back.destinations.facebook?.content).toBe("F");
    expect(back.destinations.twitter?.content).toBe("X two");
    expect(restoreDestination(state, "facebook", undefined).destinations.facebook).toBeUndefined();
  });

  it("never cuts a link at a question mark or a full stop inside it, and says when one link is longer than a post", () => {
    const link = "https://example.org/watch?V=Ab.Cd&list=Sunday?Special";
    const long = `${"Come and see. ".repeat(19)}Watch ${link} tonight.`;
    const parts = splitIntoThread(long, ["twitter"])!;
    expect(parts.filter((part) => part.includes(link))).toHaveLength(1);
    expect(cutsLink(long, ["twitter"])).toBe(false);
    const huge = `https://example.org/${"a".repeat(600)}`;
    expect(cutsLink(`Read ${huge}`, ["bluesky"])).toBe(true);
  });

  it("never overwrites a network's own text when the shared text changes", () => {
    const own = editPlatformText(state, "facebook", "Just for Facebook.");
    const changed = { ...own, content: "A new shared text." };
    expect(buildDocument(changed, [account(ids.facebook, "facebook")]).variants.facebook).toMatchObject({ content: "Just for Facebook." });
    expect(buildDocument(resetToShared(changed, "facebook"), [account(ids.facebook, "facebook")]).variants.facebook).toBeUndefined();
  });
});

describe("a draft keeps everything written, whatever is switched on", () => {
  const accounts = [account(ids.x, "twitter"), account(ids.facebook, "facebook")];
  const reopened = (state: ReturnType<typeof emptyComposer>) => stateFromDocument(composerInput.parse(buildDocument(state, accounts)));
  const full = () => {
    const state = applyThread({ ...emptyComposer(), content: "x", connectionIds: [ids.x, ids.facebook] }, ["First part.", "Second part."]);
    state.shared = { firstCommentOn: true, firstComment: "Directions in bio", madeWithAi: true, linkUrl: "https://example.org/a", repostOn: true, repostDays: "14", stopKind: "date", stopCopies: "3", stopUntil: "2027-03-01" };
    const own = editPlatformText(state, "facebook", "Only for Facebook.");
    own.destinations.facebook!.options.title = "A title";
    return own;
  };
  const written = (state: ReturnType<typeof emptyComposer>) => ({ content: state.content, thread: state.thread.map((part) => part.text), shared: state.shared,
    facebook: state.destinations.facebook && { custom: state.destinations.facebook.custom, content: state.destinations.facebook.content, title: state.destinations.facebook.options.title } });

  it.each([["both accounts on", [ids.x, ids.facebook]], ["X off", [ids.facebook]], ["Facebook off", [ids.x]], ["no account", []]])("%s", (_name, connectionIds) => {
    const state = { ...full(), connectionIds };
    expect(written(reopened(state))).toEqual(written(state));
  });

  it("keeps switched-off option text, a story's thread, and each choice", () => {
    const state = { ...full(), shared: { ...full().shared, firstCommentOn: false, repostOn: false, madeWithAi: false } };
    expect(written(reopened(state))).toEqual(written(state));
    expect(written(reopened({ ...state, type: "story" }))).toEqual(written(state));
    const whole = { ...chooseWhole(state, "facebook", true), connectionIds: [ids.x] };
    expect(getsWhole(reopened(whole), "facebook")).toBe(true);
    const dm = composerInput.parse(buildDocument(state, accounts, { on: false, keyword: "PRAY", reply: "Here is the link" }));
    expect(dm.kept?.autoDm).toEqual({ on: false, keyword: "PRAY", reply: "Here is the link" });
  });
});
