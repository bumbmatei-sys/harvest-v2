import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_MS, whenQuiet, whenTouchedOrQuiet } from "@/lib/when-quiet";

// Background work waits for a page that is complete and quiet (founder, 2 Jan 2027).
const page = new EventTarget() as EventTarget & { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
const doc = { readyState: "loading" };
beforeEach(() => {
  vi.useFakeTimers();
  page.setTimeout = setTimeout; page.clearTimeout = clearTimeout;
  doc.readyState = "loading";
  vi.stubGlobal("window", page); vi.stubGlobal("document", doc);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const act = (name: string) => page.dispatchEvent(new Event(name));

describe("work for later", () => {
  it("waits for the page to be complete, then for quiet, and starts again at every use", () => {
    const run = vi.fn();
    whenQuiet(run);
    vi.advanceTimersByTime(QUIET_MS * 3);
    expect(run).not.toHaveBeenCalled();
    act("load");
    vi.advanceTimersByTime(QUIET_MS - 1);
    act("touchstart");
    vi.advanceTimersByTime(QUIET_MS - 1);
    act("scroll");
    vi.advanceTimersByTime(QUIET_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    act("keydown");
    vi.advanceTimersByTime(QUIET_MS * 2);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("can be called off", () => {
    const run = vi.fn();
    doc.readyState = "complete";
    whenQuiet(run)();
    vi.advanceTimersByTime(QUIET_MS * 2);
    expect(run).not.toHaveBeenCalled();
  });
  it("a look that answers a touch comes at the first touch, and once", () => {
    const run = vi.fn();
    whenTouchedOrQuiet(run);
    act("pointerover"); act("pointerdown");
    act("load");
    vi.advanceTimersByTime(QUIET_MS * 2);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
