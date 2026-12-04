import { expect, it, vi } from "vitest";
import { livePrayerExpiry, livePrayerSubmissionChoices, mayPublishLivePrayer, mayRequestLivePrayerDeletion,
  projectLivePrayerWall, requireLivePrayerCollection, reviewLivePrayerIdentity, type LivePrayerActor, type LivePrayerMetadata } from "../../src/server/community-live-prayer";

vi.mock("server-only", () => ({}));

const day = 86_400_000, now = Date.UTC(2026, 11, 2);
const scope = { tenantId: "synthetic-ministry", communityId: "synthetic-community" };
const author: LivePrayerActor = { ...scope, id: "synthetic-author", role: "member", admitted: true, erased: false };
const member: LivePrayerActor = { ...author, id: "synthetic-member" };
const moderator: LivePrayerActor = { ...member, id: "synthetic-moderator", role: "moderator" };
const privateRequest: LivePrayerMetadata = { ...scope, id: "synthetic-request", authorId: author.id, authorErased: false,
  privateReviewConsent: true, wallOptIn: false, state: "new", identity: "anonymous", submittedAt: now, publishedAt: null, closedAt: null };

it("requires a deliberate name choice and separate consent, and starts every submission in the private queue", () => {
  expect(livePrayerSubmissionChoices({ identity: "anonymous", privateReviewConsent: true })).toEqual({
    identity: "anonymous", privateReviewConsent: true, wallOptIn: false, state: "new",
  });
  expect(livePrayerSubmissionChoices({ identity: "named", privateReviewConsent: true, wallOptIn: true })).toMatchObject({ state: "new", wallOptIn: true });
  for (const raw of [{ privateReviewConsent: true }, { identity: "named", privateReviewConsent: false },
    { identity: "named", privateReviewConsent: true, body: "Synthetic text must not be collected" }]) {
    expect(() => livePrayerSubmissionChoices(raw)).toThrow();
  }
});

it("requires scoped hosts and a successful metadata-only audit before disclosing identity", async () => {
  const log = vi.fn(async () => {});
  for (const actor of [member, { ...moderator, admitted: false }, { ...moderator, tenantId: "wrong" },
    { ...moderator, communityId: "wrong" }, { ...moderator, erased: true }, { ...moderator, role: "contributor" as const }]) {
    expect(await reviewLivePrayerIdentity(actor, privateRequest, now, log)).toBeNull();
  }
  expect(log).not.toHaveBeenCalled();
  for (const role of ["owner", "admin", "moderator"] as const) {
    expect(await reviewLivePrayerIdentity({ ...moderator, role }, privateRequest, now, log)).toMatchObject({ authorId: author.id, identity: "anonymous" });
  }
  expect(log).toHaveBeenCalledTimes(3);
  expect(log).toHaveBeenLastCalledWith({ ...scope, action: "community.live.prayer.review_read", actorId: moderator.id, requestId: privateRequest.id });
  expect(JSON.stringify(log.mock.calls)).not.toContain(author.id);
  await expect(reviewLivePrayerIdentity(moderator, privateRequest, now, async () => { throw new Error("Synthetic audit failure"); })).rejects.toThrow("Synthetic audit failure");
});

it("requires an independent wall opt-in and shares only the attribution chosen by the author", () => {
  expect(mayPublishLivePrayer(moderator, privateRequest, now)).toBe(false);
  const offered = { ...privateRequest, wallOptIn: true };
  expect(mayPublishLivePrayer(member, offered, now)).toBe(false);
  expect(mayPublishLivePrayer(moderator, offered, now)).toBe(true);
  expect(projectLivePrayerWall(member, offered, now, "Synthetic chosen name")).toBeNull();
  const published = { ...offered, state: "published" as const, publishedAt: now };
  expect(projectLivePrayerWall(member, published, now, "Synthetic chosen name")).toEqual({ requestId: published.id, displayName: null });
  expect(projectLivePrayerWall(member, { ...published, identity: "named" }, now, "Synthetic chosen name"))
    .toEqual({ requestId: published.id, displayName: "Synthetic chosen name" });
  expect(projectLivePrayerWall(member, { ...published, wallOptIn: false }, now, "Synthetic chosen name")).toBeNull();
});

it("expires at the earlier unpublished deadline and enforces the prayer-wall deadline", async () => {
  const closeEarly = { ...privateRequest, state: "closed" as const, closedAt: now + day };
  const closeLate = { ...closeEarly, closedAt: now + 89 * day };
  expect(livePrayerExpiry(closeEarly)).toBe(now + 31 * day);
  expect(livePrayerExpiry(closeLate)).toBe(now + 90 * day);
  const log = vi.fn(async () => {});
  expect(await reviewLivePrayerIdentity(moderator, closeEarly, now + 31 * day - 1, log)).not.toBeNull();
  expect(await reviewLivePrayerIdentity(moderator, closeEarly, now + 31 * day, log)).toBeNull();
  const published = { ...privateRequest, state: "published" as const, publishedAt: now + day, wallOptIn: true };
  expect(livePrayerExpiry(published)).toBe(now + 181 * day);
  expect(projectLivePrayerWall(member, published, now + 181 * day - 1, null)).not.toBeNull();
  expect(projectLivePrayerWall(member, published, now + 181 * day, null)).toBeNull();
});

it("allows authors to request deletion after leaving and suppresses erased or deleted records from all projections", async () => {
  expect(mayRequestLivePrayerDeletion({ ...author, admitted: false, role: null }, privateRequest)).toBe(true);
  expect(mayRequestLivePrayerDeletion(moderator, privateRequest)).toBe(false);
  expect(mayRequestLivePrayerDeletion({ ...author, communityId: "wrong" }, privateRequest)).toBe(false);
  const log = vi.fn(async () => {});
  const published = { ...privateRequest, state: "published" as const, publishedAt: now, wallOptIn: true };
  for (const removed of [{ ...published, authorErased: true }, { ...published, state: "deleted" as const }]) {
    expect(await reviewLivePrayerIdentity(moderator, removed, now, log)).toBeNull();
    expect(projectLivePrayerWall(member, removed, now, null)).toBeNull();
    expect(mayRequestLivePrayerDeletion(author, removed)).toBe(false);
  }
  expect(log).not.toHaveBeenCalled();
});

it("refuses collection even with synthetic flag values", () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_PRAYER", "enabled");
  try { expect(requireLivePrayerCollection).toThrow(expect.objectContaining({ status: 404 })); }
  finally { vi.unstubAllEnvs(); }
});
