// Undo restores what was written, never what was uploaded: a picture added or taken off since the step stays with its post.
import { describe, expect, it } from "vitest";
import { carryPictures, type Written } from "../../src/lib/social/history";
import { emptyDestination, emptyShared } from "../../src/lib/social/composer-state";
import { unusedSettings } from "../../src/lib/social/phone-composer";

const post = (content: string, media: string[], later: { text: string; media: string[] }[] = [], destinations: Written["destinations"] = {}): Written =>
  ({ content, media, thread: later.map((part, index) => ({ key: `k${index}`, ...part })), destinations, shared: emptyShared() });

describe("undo and pictures", () => {
  it("leaves a picture added after a move on the post it was added to", () => {
    const before = post("One", ["a"], [{ text: "Two", media: ["b"] }]), after = post("Two", ["b"], [{ text: "One", media: ["a"] }]);
    const restored = carryPictures(before, after, post("Two", ["b", "new"], [{ text: "One", media: ["a"] }]));
    expect([restored.content, restored.media, restored.thread.map((part) => part.media)]).toEqual(["One", ["a"], [["b", "new"]]]);
  });
  it("keeps a picture added while the words were being undone, and a removed one stays removed", () => {
    const restored = carryPictures(post("Hello", ["a"]), post("Hello there", ["a"]), post("Hello there", ["new"]));
    expect([restored.content, restored.media]).toEqual(["Hello", ["new"]]);
  });
  it("never turns a network that follows the shared pictures into one with its own list", () => {
    const own = { facebook: { ...emptyDestination(), custom: true, content: "Own words", mediaKeys: null } };
    const restored = carryPictures(post("One", ["a"], [], own), post("One more", ["a"], [], own), post("One more", ["a", "p"], [], own));
    expect(restored.media).toEqual(["a", "p"]);
    expect(restored.destinations.facebook?.mediaKeys).toBeNull();
  });
  it("keeps a network's own added picture", () => {
    const own = (content: string, mediaKeys: string[] | null) => ({ facebook: { ...emptyDestination(), custom: true, content, mediaKeys } });
    const restored = carryPictures(post("One", ["a"], [], own("Old", null)), post("One", ["a"], [], own("New", null)), post("One", ["a"], [], own("New", ["a", "mine"])));
    expect(restored.destinations.facebook).toMatchObject({ content: "Old", mediaKeys: ["a", "mine"] });
  });
});

describe("filled settings no chosen account takes", () => {
  const none = { firstComment: false, repost: false, madeWithAi: false, link: false, autoDm: false };
  it("are named, and only those that were filled in", () => {
    expect(unusedSettings(emptyShared(), none)).toEqual([]);
    const shared = { ...emptyShared(), firstCommentOn: true, firstComment: "Directions", linkUrl: "https://example.test" };
    expect(unusedSettings(shared, none)).toEqual(["firstComment", "link"]);
    expect(unusedSettings(shared, { ...none, firstComment: true }, { on: true, keyword: "", reply: "", attested: false })).toEqual(["link", "autoDm"]);
  });
});
