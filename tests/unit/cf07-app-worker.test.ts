import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { sharedScope } from "../../src/lib/shared-scope";

vi.mock("server-only", () => ({}));
const { createAppWorker, holdUntilDone, privatePage } = await import("../../src/worker/app");
const { isBufferedApiRequest } = await import("../../src/worker/buffered-api");

const streamed = (...chunks: string[]) => new Response(new ReadableStream<Uint8Array>({
  start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close(); },
}), { status: 200, headers: { "x-test": "1" } });

describe("holdUntilDone", () => {
  it("releases once, after the whole body has been read, and keeps status and headers", async () => {
    const done = vi.fn();
    const response = holdUntilDone(streamed("a", "b", "c"), done);
    expect(done).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(response.headers.get("x-test")).toBe("1");
    expect(await response.text()).toBe("abc");
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("releases when the reader cancels the body", async () => {
    const done = vi.fn();
    const response = holdUntilDone(streamed("a", "b"), done);
    await response.body!.cancel();
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("releases when the body errors", async () => {
    const done = vi.fn();
    const failing = new Response(new ReadableStream({ pull() { throw new Error("boom"); } }));
    await expect(holdUntilDone(failing, done).text()).rejects.toThrow();
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("releases at once for a response without a body", () => {
    const done = vi.fn();
    holdUntilDone(new Response(null, { status: 204 }), done);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("privatePage", () => {
  const cache = (headers: Record<string, string>) => privatePage(new Response("x", { headers })).headers.get("cache-control");
  it("makes every page private unless it explicitly says public", () => {
    expect(cache({})).toBe("private, no-store");
    expect(cache({ "cache-control": "s-maxage=60" })).toBe("private, no-store");
    expect(cache({ "cache-control": "public, max-age=60" })).toBe("public, max-age=60");
  });
  it("keeps a page that sets a cookie private even when it says public", () => {
    expect(cache({ "cache-control": "public, max-age=60", "set-cookie": "a=b; Secure" })).toBe("private, no-store");
  });
  it("tells search engines to skip a staging page and leaves other stages alone", () => {
    expect(privatePage(new Response("x"), true).headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(privatePage(new Response("x")).headers.get("x-robots-tag")).toBeNull();
  });
});

describe("app worker routing", () => {
  it("keeps the explicit buffered API on its entry and sends pages to OpenNext", () => {
    const at = (path: string, method = "GET") => isBufferedApiRequest(new Request(`https://x.invalid${path}`, { method }));
    expect(at("/api/auth/get-session")).toBe(true);
    expect(at("/api/workspaces")).toBe(true);
    expect(at("/api/workspaces/t1/files", "POST")).toBe(true);
    expect(at("/workspaces")).toBe(false);
    expect(at("/sign-in")).toBe(false);
    expect(at("/api/workspaces", "POST")).toBe(false);
  });
});

describe("request size at the Worker's door", () => {
  it("refuses a body over the cap before any page or route sees it", async () => {
    const pages = { fetch: vi.fn() };
    const request = new Request("https://x.invalid/api/workspaces", { method: "POST", body: "a".repeat(1024 * 1024 + 1) });
    const response = await createAppWorker(pages).fetch(request, {} as never, { waitUntil: () => {} });
    expect(response.status).toBe(413);
    expect(pages.fetch).not.toHaveBeenCalled();
  }, 60_000);
});

describe("Worker startup", () => {
  // Cloudflare refuses a version whose startup exceeds its CPU limit (error 10021): the entry's module scope stays light.
  it("loads the request runtime on the first request, not at module scope", () => {
    const valueImports = readFileSync("src/worker/app.ts", "utf8").split("\n").filter((line) => /^import\s(?!type\s)/.test(line));
    expect(valueImports).toEqual([]);
    const entry = readFileSync("cloudflare/worker/app-worker.mjs", "utf8");
    expect(entry).toMatch(/setServerHandlerLoader\(\(\) => import\("\.\/server\.mjs"\)\)/);
  });
  it("still answers a misconfigured request with a private 503 through the lazily loaded runtime", async () => {
    const pages = { fetch: vi.fn(async () => new Response("page")) };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await createAppWorker(pages).fetch(new Request("https://x.invalid/sign-in"), {} as never, { waitUntil() {} });
    expect(response.status).toBe(503);
    const staged = await createAppWorker(pages).fetch(new Request("https://x.invalid/sign-in"), { HARVEST_ENV: "staging" } as never, { waitUntil() {} });
    expect(staged.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("x-robots-tag")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(pages.fetch).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("worker_configuration_invalid");
    error.mockRestore();
  });
});

describe("sharedScope", () => {
  it("returns one instance per name, so separately bundled copies share the request scope", () => {
    expect(sharedScope("cf07-test")).toBe(sharedScope("cf07-test"));
    expect(sharedScope("cf07-test")).not.toBe(sharedScope("cf07-other"));
  });
});
