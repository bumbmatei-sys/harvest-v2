// Pictures belong to their post: moving, removing and reopening never takes one from a post that still has it, and a network only keeps what differs.
import { describe, expect, it } from "vitest";
import { buildDocument, emptyComposer, rootAttachments, stateFromDocument, tickMedia, type ComposerState } from "../../src/lib/social/composer-state";
import { customize, setThreadParts, threadParts } from "../../src/lib/social/phone-composer";
import type { ComposerInput } from "../../src/lib/social/composer";

const ids = { x: "11111111-1111-4111-8111-111111111111", fb: "33333333-3333-4333-8333-333333333333", li: "44444444-4444-4444-8444-444444444444" };
const connections = [
  { id: ids.x, platform: "twitter" as const, capabilities: { firstComment: "unavailable", repost: "supported", madeWithAi: "supported", link: "inline" } },
  { id: ids.fb, platform: "facebook" as const, capabilities: { firstComment: "supported", repost: "supported", madeWithAi: "unavailable", link: "inline" } },
  { id: ids.li, platform: "linkedin" as const, capabilities: { firstComment: "supported", repost: "supported", madeWithAi: "unavailable", link: "inline" } },
] as unknown as Parameters<typeof buildDocument>[1];
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const stored = (over: Partial<ComposerInput> = {}): ComposerState => stateFromDocument({ type: "post", content: "One", media: [{ fileId: A }], thread: [{ text: "Two", media: [{ fileId: B }] }], connectionIds: [ids.x], variants: {}, ...over }, connections);

describe("pictures and their posts", () => {
  it("keeps every picture with its post when another post takes the first place", () => {
    const state = stored(), [first, second] = threadParts(state, null);
    const document = buildDocument(setThreadParts(state, null, [second, first]), connections);
    expect(document.media).toEqual([{ fileId: B }]);
    expect(document.thread).toEqual([{ text: "One", media: [{ fileId: A }] }]);
  });
  it("shows only the first post's own pictures as the post's pictures", () => {
    expect(rootAttachments(stored()).map((item) => item.fileId)).toEqual([A]);
  });
  it("changes only a network's own version when a picture is removed there", () => {
    const own = customize(stored(), "twitter");
    const next = setThreadParts(own, "twitter", threadParts(own, "twitter").map((part, index) => index ? { ...part, media: [] } : part));
    const document = buildDocument(next, connections);
    expect(document.thread).toEqual([{ text: "Two", media: [{ fileId: B }] }]);
    expect((document.variants.twitter as { thread?: unknown }).thread).toEqual(["Two"]);
  });
  it("puts a picture ticked again back in its old place, and follows the post when nothing differs", () => {
    expect(tickMedia(null, ["a", "b", "c"], "b", false)).toEqual(["a", "c"]);
    expect(tickMedia(["a", "c"], ["a", "b", "c"], "b", true)).toBeNull();
    expect(tickMedia(["c"], ["a", "b", "c"], "a", true)).toEqual(["a", "c"]);
    // The network's own order is kept.
    expect(tickMedia(["c", "a"], ["a", "b", "c"], "b", true)).toEqual(["b", "c", "a"]);
  });
});

describe("first comments on a reopened draft", () => {
  const reopen = (shared: { firstCommentOn: boolean; firstComment: string }) => {
    const state: ComposerState = { ...emptyComposer(), content: "One", connectionIds: [ids.fb, ids.li] };
    state.shared = { ...state.shared, firstCommentOn: true, firstComment: "Shared one" };
    state.destinations.facebook = { custom: false, content: "", thread: [], mediaKeys: null, options: { ...customize(state, "facebook").destinations.facebook!.options, firstComment: "FB own" } };
    const again = stateFromDocument(buildDocument(state, connections), connections);
    again.shared = { ...again.shared, ...shared };
    return buildDocument(again, connections).variants;
  };
  it("lets a network that followed the shared comment keep following it", () => {
    const variants = reopen({ firstCommentOn: true, firstComment: "Changed" });
    expect(variants.linkedin?.options?.firstComment).toBe("Changed");
    expect(variants.facebook?.options?.firstComment).toBe("FB own");
  });
  it("sends no removed comment after the shared one is switched off", () => {
    const variants = reopen({ firstCommentOn: false, firstComment: "Shared one" });
    expect(variants.linkedin?.options?.firstComment).toBeUndefined();
    expect(variants.facebook?.options?.firstComment).toBe("FB own");
  });
});
