import { describe, expect, it, vi } from "vitest";
import { createBackLayers, keepMarks, type HistoryLike } from "../../src/lib/back-layers";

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
});
