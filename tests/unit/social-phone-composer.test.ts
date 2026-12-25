import { describe, expect, it } from "vitest";
import { emptyComposer, destinationText } from "../../src/lib/social/composer-state";
import { emptyComposerAutoDm } from "../../src/lib/social/auto-dm-composer";
import { chooseWhole } from "../../src/lib/social/thread-split";
import { accountLine, attachAccept, customize, editPlatformText, hasOwnMedia, hasOwnText, ownMediaKeys, reorderThreadParts, resetToShared, setOwnMedia, settingsInUse, titleLimit, titleRequired } from "../../src/lib/social/phone-composer";

describe("phone composer state", () => {
  const base = { ...emptyComposer(), content: "Sunday worship at 10am." };

  it("customizes a platform from the shared text and resets it back", () => {
    expect(hasOwnText(base, "twitter")).toBe(false);
    const own = customize(base, "twitter");
    expect(hasOwnText(own, "twitter")).toBe(true);
    expect(destinationText(own, "twitter")).toBe("Sunday worship at 10am.");
    expect(hasOwnText(own, "instagram")).toBe(false);
    const edited = editPlatformText(own, "twitter", "Worship 10am.");
    expect(destinationText(edited, "twitter")).toBe("Worship 10am.");
    expect(edited.content).toBe("Sunday worship at 10am.");
    const reset = resetToShared(edited, "twitter");
    expect(hasOwnText(reset, "twitter")).toBe(false);
    expect(destinationText(reset, "twitter")).toBe("Sunday worship at 10am.");
  });

  it("typing on a synced platform tab gives it its own text and keeps its other options", () => {
    const withTitle = { ...base, destinations: { youtube: { custom: false, content: "", thread: [], mediaKeys: ["a"], options: { ...customize(base, "youtube").destinations.youtube!.options, title: "Sermon" } } } };
    const typed = editPlatformText(withTitle, "youtube", "Full sermon");
    expect(typed.destinations.youtube).toMatchObject({ custom: true, content: "Full sermon", mediaKeys: ["a"] });
    expect(typed.destinations.youtube!.options.title).toBe("Sermon");
  });

  it("reads the account line as two names and a count", () => {
    expect(accountLine([])).toEqual({ kind: "none" });
    expect(accountLine(["X"])).toEqual({ kind: "list", first: "X", more: 0 });
    expect(accountLine(["Facebook", "Instagram"])).toEqual({ kind: "list", first: "Facebook", second: "Instagram", more: 0 });
    expect(accountLine(["Facebook", "Instagram", "X", "Threads", "Facebook"])).toEqual({ kind: "list", first: "Facebook", second: "Instagram", more: 2 });
  });

  it("puts the dot on the settings icon only when something is set", () => {
    expect(settingsInUse(base, emptyComposerAutoDm())).toBe(false);
    expect(settingsInUse({ ...base, shared: { ...base.shared, madeWithAi: true } }, emptyComposerAutoDm())).toBe(true);
    expect(settingsInUse({ ...base, shared: { ...base.shared, linkUrl: "  " } }, emptyComposerAutoDm())).toBe(false);
    expect(settingsInUse(base, { ...emptyComposerAutoDm(), on: true })).toBe(true);
    const titled = editPlatformText(base, "youtube", "x");
    expect(settingsInUse(titled, emptyComposerAutoDm())).toBe(false);
    expect(settingsInUse({ ...titled, destinations: { youtube: { ...titled.destinations.youtube!, options: { ...titled.destinations.youtube!.options, title: "Sermon" } } } }, emptyComposerAutoDm())).toBe(true);
  });

  it("names the platforms that need a title", () => {
    expect(titleRequired("youtube")).toBe(true);
    expect(titleRequired("twitter")).toBe(false);
    expect(titleLimit("youtube")).toBe(100);
    expect(titleLimit("reddit")).toBeNull();
  });

  it("splits the attachment pickers by kind and never offers subtitles or archives", () => {
    expect(attachAccept.media.split(",").every((mime) => mime.startsWith("image/") || mime.startsWith("video/"))).toBe(true);
    expect(attachAccept.pdf).toBe("application/pdf");
    expect(attachAccept.files).toContain("application/pdf");
    for (const mime of ["text/vtt", "application/zip", "text/plain", "application/x-subrip"]) expect(attachAccept.files.split(",")).not.toContain(mime);
  });
});

describe("thread reorder (drag handles, pointer, touch and keyboard)", () => {
  const parts = [{ key: "root", text: "Advent starts Sunday." }, { key: "a", text: "Week one: hope." }, { key: "b", text: "Week two: peace." }];
  const texts = (list: { text: string }[] | null) => list?.map((part) => part.text) ?? null;
  it("moves a post up or down to the place it is dropped on, and the posts between shift by one", () => {
    expect(texts(reorderThreadParts(parts, "b", "a"))).toEqual(["Advent starts Sunday.", "Week two: peace.", "Week one: hope."]);
    expect(texts(reorderThreadParts(parts, "b", "root"))).toEqual(["Week two: peace.", "Advent starts Sunday.", "Week one: hope."]);
    expect(texts(reorderThreadParts(parts, "root", "b"))).toEqual(["Week one: hope.", "Week two: peace.", "Advent starts Sunday."]);
  });
  it("keeps the posts' keys and leaves the input untouched", () => {
    expect(reorderThreadParts(parts, "b", "a")?.map((part) => part.key)).toEqual(["root", "b", "a"]);
    expect(parts.map((part) => part.key)).toEqual(["root", "a", "b"]);
  });
  it("changes nothing when dropped on itself, outside the list or with an unknown post", () => {
    expect(reorderThreadParts(parts, "a", "a")).toBeNull();
    expect(reorderThreadParts(parts, "a", null)).toBeNull();
    expect(reorderThreadParts(parts, "gone", "a")).toBeNull();
    expect(reorderThreadParts(parts, "a", "gone")).toBeNull();
  });
});

describe("a network that follows the shared post posts its pictures", () => {
  const shared = { ...emptyComposer(), content: "Sunday", media: ["1", "2"] };

  it("going back to the shared text drops the network's own picture list", () => {
    const own = setOwnMedia(customize(shared, "facebook"), "facebook", (keys) => keys.filter((key) => key !== "2"));
    const back = resetToShared(own, "facebook");
    const later = { ...back, media: [...back.media, "3"] };
    expect(ownMediaKeys(later, "facebook")).toEqual(["1", "2", "3"]);
    expect(hasOwnMedia(later, "facebook")).toBe(false);
  });

  it("pictures unticked without own text count as the network's own", () => {
    const unticked = setOwnMedia(shared, "facebook", (keys) => keys.filter((key) => key !== "2"));
    expect(hasOwnText(unticked, "facebook")).toBe(false);
    expect(hasOwnMedia(unticked, "facebook")).toBe(true);
    // Ticked again in the shared order: nothing of its own is left to say.
    const again = setOwnMedia(unticked, "facebook", () => ["1", "2"]);
    expect(hasOwnMedia(again, "facebook")).toBe(false);
    // No hidden list is left behind: a later shared picture goes out there too.
    expect(ownMediaKeys({ ...again, media: [...again.media, "3"] }, "facebook")).toEqual(["1", "2", "3"]);
  });

  it("choosing what a network without threads gets keeps its own pictures", () => {
    const unticked = setOwnMedia(shared, "instagram", () => ["1"]);
    expect(chooseWhole(unticked, "instagram", true).destinations.instagram).toMatchObject({ whole: true, mediaKeys: ["1"] });
  });
});
