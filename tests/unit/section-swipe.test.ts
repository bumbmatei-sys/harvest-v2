import { describe, expect, it } from "vitest";
import {
  COMMIT_MAX_MS, COMMIT_MIN_MS, EDGE_ZONE, RUBBER_BAND, blockReason, commitDuration, decideRelease, dragOffset, dragProgress, lockAxis,
  releaseVelocity, scrollToReveal, type SwipeNode,
} from "@/lib/section-swipe";

// Phone section swipe: the pure rules (stacked on PR 375's phone menu).
describe("direction lock", () => {
  it("waits until the finger has moved about 10px", () => {
    expect(lockAxis(4, 3)).toBe("pending");
    expect(lockAxis(9, 0)).toBe("pending");
  });
  it("locks sideways when the horizontal movement leads, otherwise up and down", () => {
    expect(lockAxis(12, 3)).toBe("horizontal");
    expect(lockAxis(-12, 5)).toBe("horizontal");
    expect(lockAxis(3, 12)).toBe("vertical");
    expect(lockAxis(8, 8)).toBe("vertical");
  });
});

describe("commit or cancel", () => {
  const base = { width: 390, index: 1, count: 3 };
  it("commits past 30% of the width", () => {
    expect(decideRelease({ ...base, dx: -130, velocity: 0 })).toMatchObject({ commit: true, direction: 1 });
    expect(decideRelease({ ...base, dx: 130, velocity: 0 })).toMatchObject({ commit: true, direction: -1 });
  });
  it("commits a short fast flick by velocity", () => {
    expect(decideRelease({ ...base, dx: -40, velocity: -0.8 })).toMatchObject({ commit: true, direction: 1 });
    expect(decideRelease({ ...base, dx: 40, velocity: 0.8 })).toMatchObject({ commit: true, direction: -1 });
  });
  it("springs back from a short slow drag", () => {
    expect(decideRelease({ ...base, dx: -60, velocity: -0.1 })).toEqual({ commit: false });
    expect(decideRelease({ ...base, dx: 0, velocity: 0 })).toEqual({ commit: false });
  });
  it("cancels a long drag flung back the other way", () => {
    expect(decideRelease({ ...base, dx: -200, velocity: 0.9 })).toEqual({ commit: false });
  });
  it("always springs back at the first and the last section", () => {
    expect(decideRelease({ ...base, index: 0, dx: 300, velocity: 2 })).toEqual({ commit: false });
    expect(decideRelease({ ...base, index: 2, dx: -300, velocity: -2 })).toEqual({ commit: false });
  });
  it("carries the finger's speed into the slide, within 280 to 380ms", () => {
    expect(commitDuration(300, 0)).toBe(COMMIT_MAX_MS);
    expect(commitDuration(300, 5)).toBe(COMMIT_MIN_MS);
    expect(commitDuration(260, 2)).toBe(293);
    const fast = decideRelease({ ...base, dx: -150, velocity: -3 });
    expect(fast.commit && fast.durationMs).toBe(COMMIT_MIN_MS);
  });
});

describe("rubber band and progress", () => {
  it("follows the finger 1:1 towards a neighbour", () => {
    expect(dragOffset(-100, 1, 3)).toBe(-100);
    expect(dragOffset(100, 1, 3)).toBe(100);
  });
  it("resists at both ends", () => {
    expect(dragOffset(100, 0, 3)).toBeCloseTo(100 * RUBBER_BAND);
    expect(dragOffset(-100, 2, 3)).toBeCloseTo(-100 * RUBBER_BAND);
    expect(dragOffset(-100, 0, 3)).toBe(-100);
  });
  it("reports progress between 0 and 1", () => {
    expect(dragProgress(-195, 390)).toBe(0.5);
    expect(dragProgress(900, 390)).toBe(1);
    expect(dragProgress(10, 0)).toBe(0);
  });
});

describe("release velocity", () => {
  it("uses the newest samples only", () => {
    expect(releaseVelocity([{ t: 0, x: 300 }, { t: 480, x: 290 }, { t: 500, x: 300 }, { t: 550, x: 250 }, { t: 600, x: 200 }])).toBeCloseTo(-1);
    expect(releaseVelocity([{ t: 0, x: 0 }])).toBe(0);
  });
});

describe("pill row scroll", () => {
  it("scrolls only as far as needed to show the pill", () => {
    expect(scrollToReveal({ left: 50, width: 80, scrollLeft: 0, viewport: 300, max: 500 })).toBe(0);
    expect(scrollToReveal({ left: 400, width: 80, scrollLeft: 0, viewport: 300, max: 500 })).toBe(196);
    expect(scrollToReveal({ left: 10, width: 80, scrollLeft: 200, viewport: 300, max: 500 })).toBe(0);
  });
});

describe("where a swipe may start", () => {
  // A small element tree without a browser: the check reads only tag, attributes, scroll sizes and the injected overflow.
  function node(tagName: string, parent: SwipeNode | null, attrs: Record<string, string> = {}, extra: Partial<SwipeNode> & { overflowX?: string } = {}): SwipeNode & { overflowX?: string } {
    return { tagName, parentElement: parent, scrollWidth: 100, clientWidth: 100, hasAttribute: (name) => name in attrs, getAttribute: (name) => attrs[name] ?? null, ...extra };
  }
  const overflowX = (n: SwipeNode) => (n as { overflowX?: string }).overflowX ?? "visible";
  const surface = node("MAIN", null);
  const content = node("DIV", surface);
  const check = (target: SwipeNode, x = 200) => blockReason({ target, surface, x, viewportWidth: 390, overflowX });

  it("allows plain content", () => { expect(check(node("P", content))).toBeNull(); });
  it("ignores the 24px system back-gesture edges", () => {
    expect(check(node("P", content), EDGE_ZONE - 1)).toBe("edge");
    expect(check(node("P", content), 390 - EDGE_ZONE + 1)).toBe("edge");
    expect(check(node("P", content), EDGE_ZONE + 1)).toBeNull();
  });
  it("ignores text fields, contenteditable and textbox roles", () => {
    expect(check(node("INPUT", content))).toBe("text");
    expect(check(node("TEXTAREA", content))).toBe("text");
    expect(check(node("SELECT", content))).toBe("text");
    expect(check(node("SPAN", node("DIV", content, {}, { isContentEditable: true })))).toBe("text");
    expect(check(node("DIV", content, { role: "textbox" }))).toBe("text");
  });
  it("ignores dialogs, sheets and popovers", () => {
    expect(check(node("BUTTON", node("DIV", content, { role: "dialog" })))).toBe("overlay");
    expect(check(node("BUTTON", node("DIV", content, { "data-slot": "sheet-content" })))).toBe("overlay");
    expect(check(node("BUTTON", node("DIV", content, { "data-slot": "popover-content" })))).toBe("overlay");
  });
  it("ignores menu and popover triggers, which open on touch-down", () => {
    expect(check(node("SVG", node("BUTTON", content, { "aria-haspopup": "menu" })))).toBe("popup");
    expect(check(node("BUTTON", content, { "aria-haspopup": "false" }))).toBeNull();
  });
  it("respects the opt-out attribute and carousels", () => {
    expect(check(node("IMG", node("DIV", content, { "data-no-section-swipe": "" })))).toBe("opt-out");
    expect(check(node("IMG", node("DIV", content, { "aria-roledescription": "carousel" })))).toBe("opt-out");
    // Drag-and-drop handles (docs folders, link in bio blocks) carry a role description, often translated.
    expect(check(node("SVG", node("BUTTON", content, { "aria-roledescription": "sortable" })))).toBe("opt-out");
    expect(check(node("BUTTON", content, { "aria-roledescription": "élément déplaçable" }))).toBe("opt-out");
  });
  it("ignores sideways scrollers but not clipped or vertical ones", () => {
    const wide = { scrollWidth: 800, clientWidth: 300 };
    expect(check(node("SPAN", node("DIV", content, {}, { ...wide, overflowX: "auto" })))).toBe("scroller");
    expect(check(node("SPAN", node("DIV", content, {}, { ...wide, overflowX: "scroll" })))).toBe("scroller");
    expect(check(node("SPAN", node("DIV", content, {}, { ...wide, overflowX: "hidden" })))).toBeNull();
    expect(check(node("SPAN", node("DIV", content, {}, { overflowX: "auto" })))).toBeNull();
  });
  it("stops at the surface", () => {
    const outside = node("DIV", null, { role: "dialog" });
    const inner = node("MAIN", outside);
    expect(blockReason({ target: node("P", inner), surface: inner, x: 200, viewportWidth: 390, overflowX })).toBeNull();
  });
});
