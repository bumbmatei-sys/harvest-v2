import { describe, expect, it } from "vitest";
import { defaultLiveEvent, fromLocalInput, liveControlActions, memberLiveStates, toLocalInput } from "../../src/lib/community-live-view";
import { liveStates, type LiveState } from "../../src/lib/community-live";

const at = (id: string, state: LiveState) => ({ id, state });

describe("Community Live screens", () => {
  it("never opens a draft or cancelled stream for members", () => {
    expect(memberLiveStates).toEqual(["scheduled", "live", "ended", "replay"]);
  });
  it("lands on the live stream, then the next scheduled one, then the latest replay or ended stream", () => {
    expect(defaultLiveEvent([at("a", "ended"), at("b", "scheduled"), at("c", "live")])?.id).toBe("c");
    expect(defaultLiveEvent([at("a", "ended"), at("b", "scheduled"), at("c", "scheduled")])?.id).toBe("b");
    expect(defaultLiveEvent([at("a", "ended"), at("b", "replay")])?.id).toBe("b");
    expect(defaultLiveEvent([])).toBeNull();
  });
  it("offers Go live only before the start and never after the end (founder, 10 Dec 2026)", () => {
    expect(liveControlActions("scheduled")).toEqual(["start"]);
    expect(liveControlActions("live")).toEqual(["end"]);
    expect(liveControlActions("ended")).toEqual(["replay"]);
    expect(liveControlActions("replay")).toEqual(["end"]);
    for (const state of liveStates) expect(state !== "scheduled" && liveControlActions(state).includes("start")).toBe(false);
    expect(liveControlActions("draft")).toEqual([]);
    expect(liveControlActions("cancelled")).toEqual([]);
  });
  it("round-trips the start time through the local date and time field", () => {
    const iso = new Date(2026, 11, 14, 10, 30).toISOString();
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("not a date")).toBeNull();
  });
});
