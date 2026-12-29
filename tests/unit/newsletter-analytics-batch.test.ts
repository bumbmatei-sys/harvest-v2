import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Database } from "../../src/db/client";

const mocks = vi.hoisted(() => ({
  installKeys: vi.fn(async () => {}),
  analyticsIn: vi.fn(),
  audienceOverview: vi.fn(),
  withNewsletter: vi.fn(),
}));

vi.mock("../../src/server/newsletter-campaigns/suppression-keys", () => ({
  installNewsletterSuppressionKeys: mocks.installKeys,
}));
vi.mock("../../src/server/newsletter-campaigns/analytics", () => ({
  analyticsIn: mocks.analyticsIn,
}));
vi.mock("../../src/server/newsletter-audience", () => ({
  audienceOverview: mocks.audienceOverview,
}));
vi.mock("../../src/server/newsletter-campaigns/access", () => ({
  id: (value: string) => value,
  unavailable: () => Object.assign(new Error("unavailable"), { status: 404 }),
  withNewsletter: mocks.withNewsletter,
}));

import { newsletterAnalyticsOverview, newsletterDashboardSummary } from "../../src/server/newsletter-campaigns/analytics-overview";

const tenant = "00000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-29T12:00:00.000Z");

const makeGroup = (campaignId: string, day: string, selected: number, accepted: number, delivered = accepted) => ({
  campaignId,
  day,
  counts: { selected, skipped: 0, queued: 0, attempted: selected, accepted, failed: 0, unknown: 0, operatorReview: 0, delivered, bounced: 0, complained: 0, unsubscribed: 0 },
  reasons: {},
});

function createFakeTx(candidates: { id: string; name: string; state: "sent" }[], groupRows: unknown[], clickCampaigns: { id: string; clicks: number | null }[]) {
  const counts = { execute: 0, select: 0, clickReport: 0, batchedGroups: 0, growth: 0 };
  const tx = {
    execute: vi.fn(async (query: { queryChunks?: unknown[] }) => {
      counts.execute++;
      const text = JSON.stringify(query);
      if (text.includes("newsletter_click_report")) {
        counts.clickReport++;
        return { rows: [{ report: { total: 120, days: [{ day: "2026-12-28", clicks: 120 }], campaigns: clickCampaigns, links: [] } }] };
      }
      if (text.includes("newsletter_analytics_groups")) {
        counts.batchedGroups++;
        return { rows: groupRows };
      }
      if (text.includes("newsletter_audience_growth")) {
        counts.growth++;
        return { rows: [] };
      }
      return { rows: [] };
    }),
    select: vi.fn(() => {
      counts.select++;
      const chain = {
        from: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: async () => candidates,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve([{ on: true }]).then(resolve),
      };
      return chain;
    }),
  };
  return { tx, counts };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.audienceOverview.mockResolvedValue({ counts: { subscribed: 20, unsubscribed: 2, suppressed: 1 } });
  mocks.analyticsIn.mockResolvedValue({
    campaign: null,
    range: { from: "2026-11-30", until: "2026-12-30", timezone: "UTC", cohort: "selected" },
    days: [],
    totals: {
      visibility: "visible",
      selected: 500,
      currentlyEligible: 500,
      skipped: 0,
      skippedByReason: {},
      queued: 0,
      attempted: 500,
      failed: 0,
      unknown: 0,
      operatorReview: 0,
      providerAccepted: { state: "recorded", count: 500 },
      outcomes: {
        delivered: { state: "recorded", count: 490 },
        bounced: { state: "recorded", count: 10 },
        complained: { state: "unavailable", count: null },
        unsubscribed: { state: "unavailable", count: null },
      },
      denominators: { attempt: 500, accept: 500, delivery: 500 },
    },
  });
});

describe("newsletter analytics batching", () => {
  it("batches 50 campaigns into a single lateral SQL query and hoists suppression keys once", async () => {
    const candidates = Array.from({ length: 50 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      name: `Campaign ${index + 1}`,
      state: "sent" as const,
    }));
    const groupRows = [
      // Campaign 1: two visible days summed
      makeGroup(candidates[0].id, "2026-12-27", 10, 10, 9),
      makeGroup(candidates[0].id, "2026-12-28", 12, 11, 11),
      // Campaign 2: one small-cohort day -> suppressed (null)
      makeGroup(candidates[1].id, "2026-12-28", 3, 3, 3),
      // Campaigns 3..50: visible
      ...candidates.slice(2).map((campaign) => makeGroup(campaign.id, "2026-12-28", 10, 10, 10)),
    ];
    const clickCampaigns = [{ id: candidates[0].id, clicks: 15 }, { id: candidates[1].id, clicks: null }];
    const { tx, counts } = createFakeTx(candidates, groupRows, clickCampaigns);
    mocks.withNewsletter.mockImplementation(async (_db, _actor, _ws, _cap, fn) => fn(tx, tenant, "owner", "owner"));

    const overview = await newsletterAnalyticsOverview({} as Database, "user-1", tenant, 30, now);

    expect(mocks.installKeys).toHaveBeenCalledTimes(1);
    expect(mocks.analyticsIn).toHaveBeenCalledTimes(1); // Only overall (null campaign), never per-campaign.
    expect(counts.batchedGroups).toBe(1);
    expect(counts.clickReport).toBe(1);
    expect(counts.growth).toBe(1);
    expect(counts.select).toBe(2); // settings + candidates
    expect(overview.campaigns).toHaveLength(50);
    expect(overview.campaigns[0].counts).toEqual({ sent: 21, delivered: 20, bounced: 0, complained: 0, unsubscribed: 0 });
    expect(overview.campaigns[0].clicks).toBe(15);
    expect(overview.campaigns[1].counts).toBeNull();
    expect(overview.campaigns[1].clicks).toBeNull();
  });

  it("batches newsletterDashboardSummary recent campaigns into one groups query and one click report query", async () => {
    const candidates = Array.from({ length: 5 }, (_, index) => ({
      id: `00000000-0000-4000-9000-${String(index + 1).padStart(12, "0")}`,
      name: `Recent ${index + 1}`,
      state: "sent" as const,
    }));
    const groupRows = [
      makeGroup(candidates[0].id, "2026-12-28", 10, 10, 10),
      makeGroup(candidates[1].id, "2026-12-28", 2, 2, 2),
      ...candidates.slice(2).map((campaign) => makeGroup(campaign.id, "2026-12-28", 8, 8, 8)),
    ];
    const clickCampaigns = [{ id: candidates[0].id, clicks: 7 }];
    const { tx, counts } = createFakeTx(candidates, groupRows, clickCampaigns);
    mocks.withNewsletter.mockImplementation(async (_db, _actor, _ws, _cap, fn) => fn(tx, tenant, "owner", "owner"));

    const summary = await newsletterDashboardSummary({} as Database, "user-1", tenant, now);

    expect(mocks.installKeys).toHaveBeenCalledTimes(1);
    expect(mocks.analyticsIn).not.toHaveBeenCalled();
    expect(counts.batchedGroups).toBe(1);
    expect(counts.clickReport).toBe(1);
    expect(counts.select).toBe(2); // candidates + settings
    expect(summary.recentCampaigns).toHaveLength(5);
    expect(summary.recentCampaigns[0]).toMatchObject({ sent: 10, clicks: 7 });
    expect(summary.recentCampaigns[1]).toMatchObject({ sent: null, clicks: 0 });
  });

  it("shares a single lazy audienceOverview read across overview and summary", async () => {
    const { tx } = createFakeTx([], [], []);
    mocks.withNewsletter.mockImplementation(async (_db, _actor, _ws, _cap, fn) => fn(tx, tenant, "owner", "owner"));
    let shared: ReturnType<typeof mocks.audienceOverview> | undefined;
    const audience = () => (shared ??= mocks.audienceOverview());

    await Promise.all([
      newsletterAnalyticsOverview({} as Database, "user-1", tenant, 30, now, { audience }),
      newsletterDashboardSummary({} as Database, "user-1", tenant, now, { audience }),
    ]);

    expect(mocks.audienceOverview).toHaveBeenCalledTimes(1);
  });
});
