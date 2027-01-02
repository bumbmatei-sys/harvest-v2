import { afterEach, expect, it, vi } from "vitest";
import { call, OfficeApiError } from "../../src/lib/office/mail";
import { mailTimeLimit } from "../../src/lib/time-limit";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("ends a write whose answer stalls after its first half", async () => {
  vi.useFakeTimers();
  // Headers arrive; the body never does. A real fetch fails the read when the signal goes off.
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => ({ ok: true, status: 200,
    json: () => new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")))) }));
  const ended = call("synthetic", { method: "POST", body: {} }).then(() => "answered", (error) => error);
  await vi.advanceTimersByTimeAsync(mailTimeLimit + 1);
  const error = await Promise.race([ended, Promise.resolve("still waiting")]);
  expect(error).toBeInstanceOf(OfficeApiError);
  expect((error as OfficeApiError).status).toBe(0);
});
