import { describe, expect, it } from "vitest";
import { chromeDuration, chromeEdge, chromeShowThreshold, chromeThreshold, initialChrome, nextChrome, type ChromeState } from "@/lib/scroll-chrome";

const run = (ys: number[], max = 2000, start: ChromeState = initialChrome) => ys.reduce((state, y) => nextChrome(state, { y, max }), start);

describe("phone scroll chrome", () => {
  it("hides on scroll down and shows on scroll up", () => {
    const down = run([0, 40, 120]);
    expect(down.hidden).toBe(true);
    expect(nextChrome(down, { y: 90, max: 2000 }).hidden).toBe(false);
  });
  it("ignores deltas under the threshold, but adds them up from the anchor", () => {
    const start = { hidden: false, anchor: 100 };
    expect(nextChrome(start, { y: 100 + chromeThreshold - 1, max: 2000 })).toMatchObject({ hidden: false, anchor: 100 });
    expect(run([103, 106, 109], 2000, start).hidden).toBe(true);
    const back = { hidden: true, anchor: 500 };
    expect(nextChrome(back, { y: 500 - chromeShowThreshold + 1, max: 2000 })).toMatchObject({ hidden: true, anchor: 500 });
    expect(run([490, 480, 500 - chromeShowThreshold], 2000, back).hidden).toBe(false);
  });
  it("measures a turn from where the person turned round", () => {
    expect(run([0, 400, 900, 876]).hidden).toBe(false);
    expect(run([0, 400, 900, 890, 1200, 1185]).hidden).toBe(true);
  });
  it("stays hidden at the end of the page, and a bounce past the end does not show it", () => {
    const hidden = run([0, 40, 400], 400);
    expect(hidden.hidden).toBe(true);
    expect(run([440, 470, 420, 400], 400, hidden).hidden).toBe(true);
  });
  it("always shows at the very top, including overscroll", () => {
    const hidden = { hidden: true, anchor: 600 };
    expect(nextChrome(hidden, { y: chromeEdge, max: 2000 }).hidden).toBe(false);
    expect(nextChrome(hidden, { y: -30, max: 2000 }).hidden).toBe(false);
  });
  it("does not count movement the page made by changing size, and still counts a person scrolling while it grows", () => {
    const hidden = run([0, 100, 700], 712);
    // Content below: the position does not move. Content above: it moves by exactly what was added.
    expect(nextChrome(hidden, { y: 700, max: 2400 }).hidden).toBe(true);
    const up = { hidden: false, anchor: 100, last: 100, max: 712 };
    expect(nextChrome(up, { y: 600, max: 1212 }).hidden).toBe(false);
    // Shorter: the browser pulls the position back to the new end.
    expect(nextChrome(hidden, { y: 500, max: 500 }).hidden).toBe(true);
    // A scroll while a chapter loads below is still a scroll.
    expect(nextChrome(up, { y: 300, max: 2400 }).hidden).toBe(true);
    expect(nextChrome(hidden, { y: 600, max: 2400 }).hidden).toBe(false);
  });
  it("after a reset, where the page is put is only the starting point; scrolling counts from there", () => {
    const back = nextChrome({ hidden: false, anchor: 0, fresh: true }, { y: 652, max: 2000 });
    expect(back).toMatchObject({ hidden: false, anchor: 652 });
    // A second jump (a chapter loads, the page moves to the verse again) is still not a person.
    const again = nextChrome(back, { y: 900, max: 2400 });
    expect(again).toMatchObject({ hidden: false, anchor: 900, fresh: true });
    // A finger, the wheel or a key clears it (the controller does that); scrolling then counts.
    expect(nextChrome({ ...again, fresh: false }, { y: 960, max: 2400 }).hidden).toBe(true);
  });
  it("a page too short to scroll past the edges never hides", () => {
    expect(run([0, 3, 6], 6).hidden).toBe(false);
  });
  it("shows while blocked (dialog, keyboard, focus in the bar) and keeps the new anchor", () => {
    const next = nextChrome({ hidden: true, anchor: 300 }, { y: 500, max: 2000, blocked: true });
    expect(next).toMatchObject({ hidden: false, anchor: 500 });
    expect(nextChrome(next, { y: 504, max: 2000 }).hidden).toBe(false);
  });
  it("slides in 200ms, instantly with reduced motion", () => {
    expect(chromeDuration(false)).toBe(200);
    expect(chromeDuration(true)).toBe(0);
  });
});
