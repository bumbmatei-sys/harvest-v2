import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
const { publicReadLimits } = await import("../../src/server/public-read-limit");

// A link shared in a meeting is opened by everyone at once, often from one address.
const together = 500;

it("lets a whole room open one shared link from one address", () => {
  for (const scope of ["discover", "community-page", "community-beacon", "creator-page", "ministry-profile", "blog", "event-cover"] as const)
    expect(publicReadLimits[scope], scope).toBeGreaterThanOrEqual(together);
});

it("gives the event picture, the heaviest of these reads, no more than other public files", () => {
  expect(publicReadLimits["event-cover"]).toBeLessThanOrEqual(publicReadLimits["public-file"]);
});
