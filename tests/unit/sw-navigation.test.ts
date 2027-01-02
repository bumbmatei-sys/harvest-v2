import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// public/sw.js, run as the browser runs it, with a stand-in line: what a person gets for a page while the network is silent or slow.
const source = readFileSync("public/sw.js", "utf8");
const offlinePage = { name: "offline.html" };

function worker(line: () => Promise<unknown>, saved: unknown = offlinePage) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn(line);
  runInNewContext(source, {
    importScripts: () => undefined, fetch, URL, URLPattern: class {}, setTimeout, clearTimeout, Promise,
    caches: { open: async () => ({ match: async (path: string) => (path === "/offline.html" ? saved : undefined), addAll: async () => undefined }) },
    self: { OFFLINE_VERSION: "test", location: { origin: "https://app.example.test" }, addEventListener: (type: string, listener: (event: unknown) => void) => { listeners[type] = listener; } },
  });
  /** Opens a page and reports what it was answered with, once it is. */
  const open = (path: string) => {
    const seen: { answer?: unknown } = {};
    listeners.fetch({ request: { method: "GET", mode: "navigate", url: `https://app.example.test${path}` },
      respondWith: (answer: Promise<unknown>) => { void answer.then((value) => { seen.answer = value; }); } });
    return seen;
  };
  const noted = vi.fn();
  const tryAgain = (path: string) => { listeners.message({ data: { type: "try-again", url: `https://app.example.test${path}` }, ports: [{ postMessage: noted }] }); return open(path); };
  return { open, tryAgain, fetch, noted };
}
const after = <T>(ms: number, value: T) => () => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
const page = { name: "the page" };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("opening a page on a poor line", () => {
  it("shows the offline screen when nothing at all has come after 20 seconds, and asks once", async () => {
    const { open, fetch } = worker(() => new Promise(() => undefined));
    const seen = open("/workspaces/a/crm/people?settings=data");
    await vi.advanceTimersByTimeAsync(19_900);
    expect(seen.answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(seen.answer).toBe(offlinePage);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives the page that answers after 15 seconds", async () => {
    const seen = worker(after(15_000, page)).open("/account/resources");
    await vi.advanceTimersByTimeAsync(15_100);
    expect(seen.answer).toBe(page);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen.answer).toBe(page);
  });

  it("keeps the offline screen when the page answers after 25 seconds", async () => {
    const seen = worker(after(25_000, page)).open("/account/resources");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen.answer).toBe(offlinePage);
  });

  it("sends an ordinary page request as it is, and only a retry after silence past the browser cache", async () => {
    const { open, fetch } = worker(() => new Promise(() => undefined));
    open("/account/resources");
    await vi.advanceTimersByTimeAsync(20_100);
    open("/account/resources");
    open("/account/learning");
    // The browser keeps a second request for one address waiting behind an unanswered first one, unless the cache is left out.
    expect(fetch.mock.calls.map((call) => (call as unknown[])[1])).toEqual([undefined, { cache: "no-store" }, undefined]);
  });

  // A page that needs longer than the limit must still open: it is given up on once only.
  it.each(["the same worker", "a worker restarted in between"])("opens a page that answers after 25 seconds on Try again, with %s", async (which) => {
    const first = worker(after(25_000, page));
    const seen = first.open("/account/resources");
    await vi.advanceTimersByTimeAsync(40_000);
    expect(seen.answer).toBe(offlinePage);
    const now = which === "the same worker" ? first : worker(after(25_000, page));
    const retry = now.tryAgain("/account/resources");
    expect(now.noted).toHaveBeenCalledWith("noted");
    await vi.advanceTimersByTimeAsync(24_000);
    expect(retry.answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(retry.answer).toBe(page);
  });

  it("keeps waiting when no offline screen is saved", async () => {
    const seen = worker(after(30_000, page), null).open("/account/resources");
    await vi.advanceTimersByTimeAsync(31_000);
    expect(seen.answer).toBe(page);
  });

  it("shows it at once when the request fails", async () => {
    const seen = worker(() => Promise.reject(new Error("offline"))).open("/account/resources");
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.answer).toBe(offlinePage);
  });

  // "Try again" loads the same address, so one that may work only once is never given up on.
  it.each(["/api/auth/verify-email?token=synthetic", "/api/auth/callback/google", "/sign-in?code=synthetic", "/connect/claim?token=synthetic", "/account/connections?state=synthetic", "/l/grace-chapel", "/@grace-chapel"])(
    "keeps waiting for %s, however long it takes", async (path) => {
      const seen = worker(after(60_000, page)).open(path);
      await vi.advanceTimersByTimeAsync(59_000);
      expect(seen.answer).toBeUndefined();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(seen.answer).toBe(page);
    });
});
