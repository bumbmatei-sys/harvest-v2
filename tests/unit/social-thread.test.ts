import { describe, expect, it } from "vitest";
import { composerInput } from "../../src/lib/social/composer";
import { buildDocument, destinationThread, emptyComposer, stateFromDocument, type ComposerState } from "../../src/lib/social/composer-state";
import { addThreadPart, customize, editPlatformText, hasOwnText, resetToShared, setThreadParts, threadOffered, threadPartCount, threadParts } from "../../src/lib/social/phone-composer";
import { maxThreadParts, socialPlatforms, supportsThread } from "../../src/lib/social/platforms";
import { destinationErrors, threadFor } from "../../src/server/social/compose-validation";
import { ZernioAdapter } from "../../src/server/social/zernio-adapter";
import { ZERNIO_TEST_KEY, zernioDouble } from "../social-fixtures";

const ids = { x: "11111111-1111-4111-8111-111111111111", th: "22222222-2222-4222-8222-222222222222", fb: "33333333-3333-4333-8333-333333333333" };
const connections = [
  { id: ids.x, platform: "twitter" as const, capabilities: { firstComment: "unavailable", repost: "supported", madeWithAi: "supported", link: "inline" } },
  { id: ids.th, platform: "threads" as const, capabilities: { firstComment: "supported", repost: "supported", madeWithAi: "unavailable", link: "inline" } },
  { id: ids.fb, platform: "facebook" as const, capabilities: { firstComment: "supported", repost: "supported", madeWithAi: "unavailable", link: "inline" } },
] as unknown as Parameters<typeof buildDocument>[1];
const base = (): ComposerState => ({ ...emptyComposer(), content: "One", connectionIds: [ids.x, ids.th, ids.fb] });

describe("thread support", () => {
  it("is offered only where the provider publishes threads: X, Threads and Bluesky", () => {
    expect(socialPlatforms.filter(supportsThread)).toEqual(["twitter", "bluesky", "threads"]);
    expect(threadOffered("post", ["facebook", "twitter"])).toBe(true);
    expect(threadOffered("post", ["facebook", "instagram"])).toBe(false);
    expect(threadOffered("story", ["twitter"])).toBe(false);
  });
});

describe("thread editing", () => {
  it("adds, edits, reorders and removes posts of the shared thread", () => {
    let state = addThreadPart(addThreadPart(base(), null), null);
    expect(threadParts(state, null)).toHaveLength(3);
    const parts = threadParts(state, null).map((part, index) => ({ ...part, text: ["One", "Two", "Three"][index] }));
    state = setThreadParts(state, null, parts);
    expect(state.content).toBe("One"); expect(state.thread.map((part) => part.text)).toEqual(["Two", "Three"]);
    state = setThreadParts(state, null, [parts[1], parts[0], parts[2]]);
    expect(state.content).toBe("Two"); expect(state.thread.map((part) => part.text)).toEqual(["One", "Three"]);
    expect(new Set(threadParts(state, null).map((part) => part.key)).size).toBe(3);
    state = setThreadParts(state, null, threadParts(state, null).slice(1));
    expect(state.content).toBe("One"); expect(state.thread.map((part) => part.text)).toEqual(["Three"]);
  });
  it("stops at the thread limit", () => {
    let state = base();
    for (let index = 0; index < maxThreadParts + 3; index++) state = addThreadPart(state, null);
    expect(threadParts(state, null)).toHaveLength(maxThreadParts);
  });
  it("gives a platform its own thread, copied from the shared one, and resets it", () => {
    const shared = setThreadParts(base(), null, [{ key: "first", text: "One" }, { key: "b", text: "Two" }]);
    expect(destinationThread(shared, "twitter").map((part) => part.text)).toEqual(["Two"]);
    expect(destinationThread(shared, "facebook")).toEqual([]);
    const own = addThreadPart(shared, "twitter");
    expect(hasOwnText(own, "twitter")).toBe(true);
    expect(threadParts(own, "twitter").map((part) => part.text)).toEqual(["One", "Two", ""]);
    expect(own.thread).toHaveLength(1);
    expect(resetToShared(own, "twitter").destinations.twitter!.thread).toEqual([]);
    expect(customize(shared, "threads").destinations.threads!.thread.map((part) => part.text)).toEqual(["Two"]);
    expect(editPlatformText(shared, "threads", "Uno").destinations.threads!.thread.map((part) => part.text)).toEqual(["Two"]);
  });
  it("counts each post against the strictest chosen thread platform", () => {
    const count = threadPartCount("a".repeat(300), ["twitter", "threads", "facebook"], "post", "none");
    expect(count.limit).toBe(280); expect(count.used).toBe(300);
    expect(threadPartCount("hi", ["facebook"], "post", "none").limit).toBeNull();
  });
});

describe("thread document", () => {
  it("sends the shared thread and a platform's own thread, and restores both", () => {
    let state = setThreadParts(base(), null, [{ key: "first", text: "One" }, { key: "b", text: "Two" }]);
    state = setThreadParts(state, "threads", [{ key: "first", text: "Uno" }, { key: "c", text: "Dos" }, { key: "d", text: "Tres" }]);
    const document = buildDocument(state, connections);
    expect(document.thread).toEqual(["Two"]);
    expect(document.variants.threads).toMatchObject({ mode: "custom", content: "Uno", thread: ["Dos", "Tres"] });
    expect(composerInput.parse(document)).toMatchObject({ thread: ["Two"] });
    expect(threadFor(document, "twitter")).toEqual(["Two"]);
    expect(threadFor(document, "threads")).toEqual(["Dos", "Tres"]);
    expect(threadFor(document, "facebook")).toEqual([]);
    const restored = stateFromDocument(document);
    expect(threadParts(restored, null).map((part) => part.text)).toEqual(["One", "Two"]);
    expect(threadParts(restored, "threads").map((part) => part.text)).toEqual(["Uno", "Dos", "Tres"]);
  });
  it("keeps the thread in the draft and leaves it out only when sending, for other post types or without a thread platform", () => {
    const state = setThreadParts(base(), null, [{ key: "first", text: "One" }, { key: "b", text: "Two" }]);
    const story = buildDocument({ ...state, type: "story" }, connections), facebookOnly = buildDocument({ ...state, connectionIds: [ids.fb] }, connections);
    expect(story.thread).toEqual(["Two"]);
    expect(facebookOnly.thread).toEqual(["Two"]);
    expect(threadFor(story, "twitter")).toEqual([]);
    expect(threadFor(facebookOnly, "facebook")).toEqual([]);
  });
  it("refuses a thread without its first post, an empty thread and one over the limit", () => {
    const doc = { type: "post", content: "One", connectionIds: [], variants: {} };
    expect(composerInput.safeParse({ ...doc, thread: [] }).success).toBe(false);
    expect(composerInput.safeParse({ ...doc, thread: Array(maxThreadParts).fill("x") }).success).toBe(false);
    expect(composerInput.safeParse({ ...doc, variants: { twitter: { mode: "custom", thread: ["x"] } } }).success).toBe(false);
    expect(composerInput.safeParse({ ...doc, variants: { twitter: { mode: "custom", content: "a", thread: ["x"] } } }).success).toBe(true);
  });
});

describe("thread checks", () => {
  it("checks each post on its own and refuses threads where they are not published", () => {
    expect(destinationErrors("twitter", "post", "One", undefined, [], ["Two"]).errors).toEqual([]);
    expect(destinationErrors("twitter", "post", "One", undefined, [], ["a".repeat(281)]).errors).toContain("THREAD_PART_TOO_LONG");
    expect(destinationErrors("threads", "post", "One", undefined, [], [" "]).errors).toContain("THREAD_PART_EMPTY");
    expect(destinationErrors("facebook", "post", "One", undefined, [], ["Two"]).errors).toContain("THREAD_UNAVAILABLE");
    expect(destinationErrors("twitter", "article", "One", { title: "T" }, [], ["Two"]).errors).toContain("THREAD_UNAVAILABLE");
  });
});

describe("thread delivery", () => {
  const request = { idempotencyKey: "0a1b2c3d-1111-4222-8333-444455556666", accountRef: "acc-x-1", platform: "twitter" as const, content: "One",
    media: [{ kind: "image" as const, url: "https://files.example.org/a.jpg" }], draftType: "post" as const };
  it("sends every post as thread items, the attachments with the first", async () => {
    const double = zernioDouble(), adapter = new ZernioAdapter({ fetch: double.fetch, sleep: async () => {} });
    await adapter.publishPost({ secret: ZERNIO_TEST_KEY }, { ...request, thread: ["Two", "Three"] });
    const body = double.requests[0].body as Record<string, unknown>;
    expect(body.mediaItems).toBeUndefined();
    expect(body.platforms).toEqual([{ platform: "twitter", accountId: "acc-x-1", platformSpecificData: { threadItems: [
      { content: "One", mediaItems: [{ type: "image", url: "https://files.example.org/a.jpg" }] }, { content: "Two" }, { content: "Three" }] } }]);
  });
  it("sends a single post unchanged when there is no thread", async () => {
    const double = zernioDouble(), adapter = new ZernioAdapter({ fetch: double.fetch, sleep: async () => {} });
    await adapter.publishPost({ secret: ZERNIO_TEST_KEY }, request);
    const body = double.requests[0].body as Record<string, unknown>;
    expect(body.mediaItems).toEqual([{ type: "image", url: "https://files.example.org/a.jpg" }]);
    expect(body.platforms).toEqual([{ platform: "twitter", accountId: "acc-x-1" }]);
  });
});
