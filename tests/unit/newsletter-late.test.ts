import { describe, expect, it } from "vitest";
import { newsletterLateMs, newsletterMissed } from "../../src/lib/newsletter-late";

describe("a newsletter that will never go", () => {
  const now = Date.parse("2026-12-23T12:00:00Z"), at = (ago: number) => new Date(now - ago).toISOString();
  it("is a scheduled one that is 24 hours or more past its time", () => {
    expect(newsletterMissed("scheduled", at(newsletterLateMs - 1), now)).toBe(false);
    expect(newsletterMissed("scheduled", at(newsletterLateMs), now)).toBe(true);
    expect(newsletterMissed("scheduled", null, now)).toBe(false);
  });
  it("is never one that has started or finished", () => {
    for (const state of ["sending", "sent", "partial", "cancelled", "failed", "draft"]) expect(newsletterMissed(state, at(2 * newsletterLateMs), now)).toBe(false);
  });
});
