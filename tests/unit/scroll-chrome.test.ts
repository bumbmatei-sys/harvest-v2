import { describe, expect, it } from "vitest";
import { chromeDuration, chromeEdge, chromeThreshold, initialChrome, nextChrome, type ChromeState } from "@/lib/scroll-chrome";

const run = (ys: number[], max = 2000, start: ChromeState = initialChrome) => ys.reduce((state, y) => nextChrome(state, { y, max }), start);

describe("phone scroll chrome", () => {
  it("hides on scroll down and shows on scroll up", () => {
    const down = run([0, 40, 120]);
    expect(down.hidden).toBe(true);
    expect(nextChrome(down, { y: 100, max: 2000 }).hidden).toBe(false);
  });
  it("ignores deltas under the threshold, but adds them up from the anchor", () => {
    const start = { hidden: false, anchor: 100 };
    expect(nextChrome(start, { y: 100 + chromeThreshold - 1, max: 2000 })).toBe(start);
    const hidden = run([103, 106, 109], 2000, start);
    expect(hidden.hidden).toBe(true);
    const back = { hidden: true, anchor: 500 };
    expect(nextChrome(back, { y: 500 - chromeThreshold + 1, max: 2000 })).toBe(back);
    expect(nextChrome(back, { y: 500 - chromeThreshold, max: 2000 }).hidden).toBe(false);
  });
  it("always shows at the very top and the very bottom, including overscroll", () => {
    const hidden = { hidden: true, anchor: 600 };
    expect(nextChrome(hidden, { y: chromeEdge, max: 2000 }).hidden).toBe(false);
    expect(nextChrome(hidden, { y: -30, max: 2000 }).hidden).toBe(false);
    expect(nextChrome({ hidden: false, anchor: 1900 }, { y: 2000 - chromeEdge, max: 2000 }).hidden).toBe(false);
    expect(nextChrome({ hidden: false, anchor: 1900 }, { y: 2040, max: 2000 }).hidden).toBe(false);
  });
  it("a page too short to scroll past the edges never hides", () => {
    expect(run([0, 3, 6], 6).hidden).toBe(false);
  });
  it("shows while blocked (dialog, keyboard, focus in the bar) and keeps the new anchor", () => {
    const next = nextChrome({ hidden: true, anchor: 300 }, { y: 500, max: 2000, blocked: true });
    expect(next).toEqual({ hidden: false, anchor: 500 });
    expect(nextChrome(next, { y: 504, max: 2000 }).hidden).toBe(false);
  });
  it("slides in 200ms, instantly with reduced motion", () => {
    expect(chromeDuration(false)).toBe(200);
    expect(chromeDuration(true)).toBe(0);
  });
});
