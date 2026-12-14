import { describe, expect, it } from "vitest";
import { FLICK_DISTANCE, FLICK_VELOCITY, decideTabRelease, onBar, pressOnOpenMenu, tabIndexAt, type ReleaseInput } from "@/lib/tab-bar-gesture";

// Phone bottom bar press-and-slide (Phase 7): the pure rules.
const spans = [{ left: 14, right: 82 }, { left: 82, right: 150 }, { left: 150, right: 218 }, { left: 218, right: 286 }, { left: 286, right: 354 }];

describe("the tab under the finger", () => {
  it("is the tab whose span holds x", () => {
    expect(tabIndexAt(20, spans)).toBe(0);
    expect(tabIndexAt(100, spans)).toBe(1);
    expect(tabIndexAt(353, spans)).toBe(4);
  });
  it("is the end tab past either end of the bar", () => {
    expect(tabIndexAt(0, spans)).toBe(0);
    expect(tabIndexAt(390, spans)).toBe(4);
  });
  it("is none without tabs", () => expect(tabIndexAt(10, [])).toBe(-1));
  it("counts a finger a little above the bar as on it", () => {
    expect(onBar(790, 800)).toBe(true);
    expect(onBar(760, 800)).toBe(false);
  });
});

describe("what letting go does", () => {
  const base: ReleaseInput = { mode: "slide", start: 0, hovered: 0, count: 5, dx: 0, velocity: 0, overBar: true, menuTab: -1, item: null };
  it("leaves a plain tap to the link", () => {
    expect(decideTabRelease({ ...base, mode: "pressed" })).toEqual({ kind: "none" });
  });
  it("closes a menu left open on a plain tap, and the link still opens itself", () => {
    expect(decideTabRelease({ ...base, mode: "pressed", menuTab: 0 })).toEqual({ kind: "dismiss" });
  });
  it("opens the tab the finger slid to", () => {
    expect(decideTabRelease({ ...base, hovered: 2, dx: 140 })).toEqual({ kind: "tab", tab: 2 });
    expect(decideTabRelease({ ...base, start: 3, hovered: 1, dx: -140 })).toEqual({ kind: "tab", tab: 1 });
  });
  it("opens nothing when the finger is dragged off the bar and let go there", () => {
    expect(decideTabRelease({ ...base, hovered: 2, dx: 140, overBar: false })).toEqual({ kind: "none" });
    expect(decideTabRelease({ ...base, start: 1, hovered: 1, dx: FLICK_DISTANCE, velocity: FLICK_VELOCITY, overBar: false })).toEqual({ kind: "none" });
  });
  it("moves one tab on a short fast flick that ends on the start tab", () => {
    expect(decideTabRelease({ ...base, start: 1, hovered: 1, dx: FLICK_DISTANCE, velocity: FLICK_VELOCITY })).toEqual({ kind: "tab", tab: 2 });
    expect(decideTabRelease({ ...base, start: 1, hovered: 1, dx: -FLICK_DISTANCE, velocity: -FLICK_VELOCITY })).toEqual({ kind: "tab", tab: 0 });
  });
  it("does nothing for a slow short slide, a flick back, or a flick past the last tab", () => {
    expect(decideTabRelease({ ...base, start: 1, hovered: 1, dx: 30, velocity: 0.1 })).toEqual({ kind: "none" });
    expect(decideTabRelease({ ...base, start: 1, hovered: 1, dx: 30, velocity: -0.9 })).toEqual({ kind: "none" });
    expect(decideTabRelease({ ...base, start: 4, hovered: 4, dx: 40, velocity: 1 })).toEqual({ kind: "none" });
  });
  it("opens the menu item the finger is on", () => {
    expect(decideTabRelease({ ...base, mode: "menu", hovered: 1, menuTab: 1, item: "connect", overBar: false })).toEqual({ kind: "item", tab: 1, section: "connect" });
  });
  it("keeps a menu open when let go on the bar, closes it when let go elsewhere", () => {
    expect(decideTabRelease({ ...base, mode: "menu", menuTab: 0 })).toEqual({ kind: "keep" });
    expect(decideTabRelease({ ...base, mode: "menu", hovered: 2, menuTab: 2 })).toEqual({ kind: "keep" });
    expect(decideTabRelease({ ...base, mode: "menu", menuTab: 0, overBar: false })).toEqual({ kind: "close" });
  });
  it("opens a tab without a menu that a hold slid onto", () => {
    expect(decideTabRelease({ ...base, mode: "menu", hovered: 2, menuTab: -1 })).toEqual({ kind: "tab", tab: 2 });
    expect(decideTabRelease({ ...base, mode: "menu", hovered: 2, menuTab: -1, overBar: false })).toEqual({ kind: "none" });
  });
});

describe("a new press while a menu is open", () => {
  it("picks the menu back up on its own tab", () => expect(pressOnOpenMenu(1, 1)).toBe("resume"));
  it("closes the menu on another tab", () => expect(pressOnOpenMenu(1, 3)).toBe("close"));
  it("does nothing without an open menu", () => expect(pressOnOpenMenu(-1, 2)).toBe("none"));
});
