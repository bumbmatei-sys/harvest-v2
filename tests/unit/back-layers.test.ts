import { describe, expect, it, vi } from "vitest";
import { createBackLayers, historyOwnsMark, keepMarks, mergedHistoryState, subscribeHistoryChange, withoutHarvestMarks, withoutHistoryKey, type HistoryLike } from "../../src/lib/back-layers";

// A small model of the browser's history: entries with a state and an address; back() reports the entry it lands on.
function browser() {
  const entries = [{ state: null as unknown, url: "/home" }, { state: null as unknown, url: "/list" }];
  let at = 1;
  const api: HistoryLike & { url: () => string; userBack: () => void; size: () => number; visit: (url: string) => void } = {
    get state() { return entries[at].state; },
    pushState(state) { entries.splice(at + 1); entries.push({ state, url: entries[at].url }); at++; },
    replaceState(state) { entries[at] = { state, url: entries[at].url }; },
    back() { api.userBack(); },
    url: () => entries[at].url,
    userBack() { if (at === 0) return; at--; layers.pop(entries[at].state); },
    size: () => at + 1,
    visit(url) { entries.splice(at + 1); entries.push({ state: null, url }); at++; },
  };
  const layers = createBackLayers(api, api.url);
  return { api, layers };
}

describe("back layers", () => {
  it("Back closes the open layer and stays on the page; the next Back leaves", () => {
    const { api, layers } = browser();
    const release: (() => void)[] = [];
    const close = vi.fn(() => release[0]());
    release.push(layers.open(close));
    api.userBack();
    expect(close).toHaveBeenCalledTimes(1);
    expect(api.url()).toBe("/list");
    api.userBack();
    expect(api.url()).toBe("/home");
  });

  it("closes only the top layer, one Back each", () => {
    const { api, layers } = browser();
    const closed: string[] = [], release: Record<string, () => void> = {};
    for (const name of ["sheet", "dialog"]) release[name] = layers.open(() => { closed.push(name); release[name](); });
    api.userBack();
    expect(closed).toEqual(["dialog"]);
    api.userBack();
    expect(closed).toEqual(["dialog", "sheet"]);
    expect(api.url()).toBe("/list");
    api.userBack();
    expect(api.url()).toBe("/home");
  });

  it("keeps a layer that refuses to close (unsaved work) and asks again on the next Back", () => {
    const { api, layers } = browser();
    const close = vi.fn();
    layers.open(close);
    api.userBack();
    api.userBack();
    expect(close).toHaveBeenCalledTimes(2);
    expect(api.url()).toBe("/list");
  });

  it("does not pile up entries, and leaves in one Back after closing from the screen", () => {
    const { api, layers } = browser();
    for (let i = 0; i < 3; i++) layers.open(() => {})();
    expect(api.size()).toBe(3);
    api.userBack();
    expect(api.url()).toBe("/home");
  });

  it("does not undo a navigation made from inside a layer", () => {
    const { api, layers } = browser();
    const release = layers.open(() => {});
    api.visit("/record");
    release();
    expect(api.url()).toBe("/record");
    api.userBack();
    expect(api.url()).toBe("/list");
  });
});

describe("the router rewriting an entry", () => {
  it("keeps the marks at the same address, not at another one", () => {
    let state: unknown = { harvestLayer: "a", harvestSettings: ["home"], other: 1 };
    const history = { get state() { return state; }, replaceState: ((data: unknown) => { state = data; }) as (data: unknown, unused: string, url?: string) => void };
    keepMarks(history, () => "https://harvest.test/w/home");
    history.replaceState({ router: true }, "", "/w/home");
    expect(state).toEqual({ router: true, harvestLayer: "a", harvestSettings: ["home"] });
    history.replaceState({ harvestLayer: "b" }, "");
    expect(state).toEqual({ harvestLayer: "b", harvestSettings: ["home"] });
    history.replaceState({ router: true }, "", "/w/tasks");
    expect(state).toEqual({ router: true });
  });

  it("merges and removes history keys while stripping Next.js internal keys so pushState/replaceState syncs the router", () => {
    const initial = { __NA: true, _N: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: [] }, custom: "keep", harvestLayer: "layer-1", harvestSidePane: "pane-1" };
    expect(mergedHistoryState(initial, { harvestReport: "r-1" })).toEqual({ custom: "keep", harvestLayer: "layer-1", harvestSidePane: "pane-1", harvestReport: "r-1" });
    expect(withoutHarvestMarks(initial)).toEqual({ custom: "keep" });
    expect(withoutHarvestMarks({ __NA: true, _N: true, __PRIVATE_NEXTJS_INTERNALS_TREE: {}, harvestLayer: "layer-1" })).toBeNull();
    expect(mergedHistoryState(null)).toBeNull();

    let state: unknown = initial;
    const history = { get state() { return state; }, replaceState: ((data: unknown) => { state = data; }) as (data: unknown, unused: string, url?: string) => void };
    keepMarks(history, () => "https://harvest.test/w/home");
    history.replaceState(withoutHistoryKey(history.state, "harvestSidePane"), "", "/w/home");
    expect(state).toEqual({ custom: "keep", harvestLayer: "layer-1" });
    expect("harvestSidePane" in (state as Record<string, unknown>)).toBe(false);
    expect("__NA" in (state as Record<string, unknown>)).toBe(false);
    expect("_N" in (state as Record<string, unknown>)).toBe(false);
    expect("__PRIVATE_NEXTJS_INTERNALS_TREE" in (state as Record<string, unknown>)).toBe(false);
    history.replaceState(withoutHistoryKey(history.state, "harvestLayer"), "", "/w/home");
    expect(state).toEqual({ custom: "keep" });
    history.replaceState(withoutHistoryKey(history.state, "custom"), "", "/w/home");
    expect(state).toBeNull();
  });

  it("stripUndefined does not mutate arrays or drop non-harvest undefined keys", () => {
    let state: unknown = { harvestLayer: "a" };
    const history = { get state() { return state; }, replaceState: ((data: unknown) => { state = data; }) as (data: unknown, unused: string, url?: string) => void };
    keepMarks(history, () => "https://harvest.test/w/home");
    history.replaceState({ other: undefined, harvestLayer: undefined }, "", "/w/home");
    expect(state).toEqual({ other: undefined });
    expect("other" in (state as Record<string, unknown>)).toBe(true);
    expect("harvestLayer" in (state as Record<string, unknown>)).toBe(false);
    const list = [1, undefined, 3];
    history.replaceState(list, "", "/w/other");
    expect(state).toBe(list);
    state = { harvestLayer: "a", harvestSettings: ["home"], custom: 1 };
    const sameUrlList = ["x", "y"];
    history.replaceState(sameUrlList, "", "/w/home");
    expect(state).toBe(sameUrlList);
    expect(mergedHistoryState(withoutHarvestMarks({ __NA: true, custom: "keep", harvestLayer: "stale-layer" }), { harvestSettings: ["home"] })).toEqual({ custom: "keep", harvestSettings: ["home"] });
  });

  it("checks exact top-entry mark ownership before unwinding back()", () => {
    expect(historyOwnsMark({ harvestSidePane: "abc" }, "harvestSidePane", "abc")).toBe(true);
    expect(historyOwnsMark({ harvestSidePane: "xyz" }, "harvestSidePane", "abc")).toBe(false);
    expect(historyOwnsMark({ harvestLayer: "layer-1" }, "harvestSidePane", "abc")).toBe(false);
    expect(historyOwnsMark(null, "harvestSidePane", "abc")).toBe(false);
  });

  it("coordinates keepMarks and subscribeHistoryChange regardless of mount/unmount order", () => {
    let state: unknown = { harvestLayer: "a", __NA: true };
    const history = {
      get state() { return state; },
      pushState: ((data: unknown) => { state = data; }) as (data: unknown, unused: string, url?: string | URL | null) => void,
      replaceState: ((data: unknown) => { state = data; }) as (data: unknown, unused: string, url?: string | URL | null) => void,
    };
    const seen = vi.fn();
    // Subscribe BEFORE keepMarks (the order that previously leaked ScrollMemory on unmount).
    const unsubscribe = subscribeHistoryChange(history, () => "https://harvest.test/w/home", seen);
    const wrappedReplace = history.replaceState;
    keepMarks(history, () => "https://harvest.test/w/home");
    expect(history.replaceState).toBe(wrappedReplace);

    history.replaceState({ __NA: true, router: 1 }, "", "/w/home");
    expect(state).toEqual({ __NA: true, router: 1, harvestLayer: "a" });
    expect(seen).toHaveBeenCalledTimes(1);

    history.pushState({ __NA: true, page: 2, harvestLayer: "b" }, "", "/w/home");
    expect(seen).toHaveBeenCalledTimes(2);

    unsubscribe();
    history.replaceState({ __NA: true, router: 2 }, "", "/w/home");
    expect(state).toEqual({ __NA: true, router: 2, harvestLayer: "b" });
    expect(seen).toHaveBeenCalledTimes(2);
  });
});
