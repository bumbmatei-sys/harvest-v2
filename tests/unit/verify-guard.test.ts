import { describe, expect, it } from "vitest";
import { createVerifyGuard } from "@/lib/verify-guard";

describe("sign-in verify guard", () => {
  it("lets one check run at a time and ignores duplicates", () => {
    const guard = createVerifyGuard();
    const first = guard.begin();
    expect(first).not.toBeNull();
    // The sixth digit completing twice, or a submit on top of it, starts nothing.
    expect(guard.begin()).toBeNull();
    expect(guard.begin()).toBeNull();
  });
  it("frees the guard after a failed check so the person can try again", () => {
    const guard = createVerifyGuard();
    const ticket = guard.begin()!;
    guard.end(ticket);
    expect(guard.begin()).not.toBeNull();
  });
  it("stays closed after a success: the used code can never be sent again", () => {
    const guard = createVerifyGuard();
    guard.begin();
    // Success never calls end: the page is leaving.
    expect(guard.begin()).toBeNull();
    expect(guard.begin()).toBeNull();
  });
  it("a superseded check may not show its result, and a new check can start", () => {
    const guard = createVerifyGuard();
    const old = guard.begin()!;
    expect(guard.isCurrent(old)).toBe(true);
    guard.supersede();
    expect(guard.isCurrent(old)).toBe(false);
    const next = guard.begin();
    expect(next).not.toBeNull();
    expect(guard.isCurrent(next!)).toBe(true);
    // The old check finishing late does not free the newer one.
    guard.end(old);
    expect(guard.begin()).toBeNull();
  });
});
