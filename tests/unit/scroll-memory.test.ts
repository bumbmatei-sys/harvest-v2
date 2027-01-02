import { describe, expect, it, vi } from "vitest";
import { isClampedRestoreScroll, KEEP, load, reachable, recall, remember, shouldHandlePop, STORAGE_KEY } from "../../src/lib/scroll-memory";

describe("scroll memory (U01-09)", () => {
  it("keeps one position per address, newest last, and no more than KEEP", () => {
    let positions = remember([], "/a?x=1", 120.4);
    positions = remember(positions, "/b", 5);
    positions = remember(positions, "/a?x=1", 300);
    expect(positions).toEqual([["/b", 5], ["/a?x=1", 300]]);
    for (let index = 0; index < KEEP + 10; index++) positions = remember(positions, `/p${index}`, index);
    expect(positions).toHaveLength(KEEP);
    expect(recall(positions, "/p49")).toBe(49);
    expect(recall(positions, "/b")).toBeNull();
  });
  it("never stores a negative position", () => expect(recall(remember([], "/a", -40), "/a")).toBe(0));
  it("waits until the page is tall enough", () => {
    expect(reachable(900, 1200, 700)).toBe(false);
    expect(reachable(500, 1200, 700)).toBe(true);
  });
  it("loads only well-formed saved positions", () => {
    const storage = (value: string | null) => ({ getItem: (key: string) => key === STORAGE_KEY ? value : null });
    expect(load(storage(JSON.stringify([["/a", 10], ["/b", "x"], 7, ["/c", 3]])))).toEqual([["/a", 10], ["/c", 3]]);
    expect(load(storage("not json"))).toEqual([]);
    expect(load(storage(null))).toEqual([]);
    expect(load(undefined)).toEqual([]);
  });
  it("ignores popstate at the same address and handles real navigations", () => {
    expect(shouldHandlePop("/list?tab=1", "/list?tab=1")).toBe(false);
    expect(shouldHandlePop("/list?tab=1", "/list?tab=2")).toBe(true);
    expect(shouldHandlePop("/detail", "/list")).toBe(true);
  });
  it("ignores smaller scroll events caused by a clamped restore", () => {
    expect(isClampedRestoreScroll({ key: "/list", target: 900 }, "/list", 420)).toBe(true);
    expect(isClampedRestoreScroll({ key: "/list", target: 900 }, "/list", 900)).toBe(false);
    expect(isClampedRestoreScroll({ key: "/list", target: 900 }, "/other", 420)).toBe(false);
    expect(isClampedRestoreScroll(null, "/list", 420)).toBe(false);
  });
});

import { recallView, rememberView } from "../../src/lib/remembered-view";
import { ledgerFiltersSchema } from "../../src/lib/ledger-filters-schema";
describe("remembered views (U01-09)", () => {
  const store = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key) }; };
  it("keeps the ledger filters and gives them back through the schema", () => {
    const storage = store();
    rememberView(storage, "ledger:t", { type: "expense", from: "2026-12-01" });
    expect(recallView(storage, "ledger:t", ledgerFiltersSchema)).toEqual({ type: "expense", from: "2026-12-01" });
    rememberView(storage, "ledger:t", {});
    expect(recallView(storage, "ledger:t", ledgerFiltersSchema)).toBeNull();
  });
  it("drops an entry that does not fit the schema", () => {
    const storage = store();
    storage.setItem("hv:view:ledger:t", JSON.stringify({ type: "everything", extra: 1 }));
    expect(recallView(storage, "ledger:t", ledgerFiltersSchema)).toBeNull();
    storage.setItem("hv:view:ledger:t", "{broken");
    expect(recallView(storage, "ledger:t", ledgerFiltersSchema)).toBeNull();
    expect(recallView(undefined, "ledger:t", ledgerFiltersSchema)).toBeNull();
  });
});

import { adoptUser, forgetRemembered, userKey } from "../../src/lib/scroll-memory";
describe("what a tab remembers is for one person (U01-09)", () => {
  const store = (seed: Record<string, string> = {}) => {
    const data = new Map(Object.entries(seed));
    return { get length() { return data.size; }, key: (index: number) => [...data.keys()][index] ?? null, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key), data };
  };
  it("labels people without keeping their address", () => {
    expect(userKey("a@example.test")).not.toContain("example");
    expect(userKey("a@example.test")).toBe(userKey("a@example.test"));
    expect(userKey("a@example.test")).not.toBe(userKey("b@example.test"));
    expect(userKey(undefined)).toBe("anonymous");
  });
  it("keeps the saved scroll and filters for the same person and clears them for another", () => {
    const storage = store({ "hv:scroll": "[[\"/a\",5]]", "hv:view:ledger:t": "{}", "other": "keep" });
    expect(adoptUser(storage, "u1")).toBe(false); // first visit: nothing was known, only the label is set
    storage.setItem("hv:scroll", "[[\"/a\",5]]"); storage.setItem("hv:view:ledger:t", "{\"type\":\"expense\"}");
    expect(adoptUser(storage, "u1")).toBe(false);
    expect(storage.data.get("hv:view:ledger:t")).toBe("{\"type\":\"expense\"}");
    expect(adoptUser(storage, "u2")).toBe(true);
    expect([...storage.data.keys()].sort()).toEqual(["hv:user", "other"]);
    expect(storage.data.get("hv:user")).toBe("u2");
  });
  it("forgets the phone dock's last tool at sign-out (localStorage, hv: prefix) and not other keys", async () => {
    const { toolKey, writeLastTool, readLastTool } = await import("../../src/lib/phone-memory");
    const storage = store({ other: "keep" });
    vi.stubGlobal("window", { dispatchEvent: () => true });
    writeLastTool("u1", "ministry", "finance", storage); writeLastTool("u1", "personal", "bible", storage);
    expect(readLastTool("u1", "ministry", storage)).toBe("finance");
    expect([...storage.data.keys()].sort()).toEqual(["other", toolKey("u1", "ministry"), toolKey("u1", "personal")].sort());
    forgetRemembered(storage);
    expect([...storage.data.keys()]).toEqual(["other"]);
    vi.unstubAllGlobals();
  });
  it("does nothing when storage is unavailable", () => expect(adoptUser(undefined, "u1")).toBe(false));
  it("forgets filters, scroll and the remembered person at sign-out, and nothing else", () => {
    const storage = store({ "hv:scroll": "[]", "hv:view:ledger:t": "{}", "hv:user": "u1", other: "keep" });
    forgetRemembered(storage);
    expect([...storage.data.keys()]).toEqual(["other"]);
    expect(() => forgetRemembered(undefined)).not.toThrow();
  });
});
