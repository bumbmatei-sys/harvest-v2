import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exceedsLimit, planLimit } from "../../src/lib/plan-catalog";

describe("managedAds in-flight quota migration (0434)", () => {
  const sql = readFileSync("drizzle/0434_managed_ads_inflight_quota.sql", "utf8");

  it("uses a single-anchor pg_get_functiondef patch on public.ministry_plan_count", () => {
    expect(sql).toContain("pg_catalog.pg_get_functiondef('public.ministry_plan_count(uuid,text)'::regprocedure)");
    expect(sql).toContain("ministry_plan_count managedAds anchor missing");
    expect(sql).toContain("SELECT count(*) INTO n FROM public.ads_campaigns WHERE tenant_id = p_tenant");
  });

  it("adds tenant-scoped ministry_plan_count_read RLS policy on public.ads_launch_requests", () => {
    expect(sql).toContain("DROP POLICY IF EXISTS ministry_plan_count_read ON public.ads_launch_requests");
    expect(sql).toContain("CREATE POLICY ministry_plan_count_read ON public.ads_launch_requests FOR SELECT TO %I");
    expect(sql).toContain("current_setting('app.ministry_plan_count', true) = 'on'");
    expect(sql).toContain("tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid");
  });

  it("counts launching and ambiguous campaign/new-boost requests not already linked to a counted campaign", () => {
    expect(sql).toContain("r.status IN ('launching', 'ambiguous')");
    expect(sql).toContain("r.kind = 'campaign' OR (r.kind = 'boost' AND nullif(r.payload->>'existingAdSetId', '') IS NULL)");
    expect(sql).toContain("r.result_campaign_id IS NULL");
    expect(sql).toContain("NOT EXISTS");
    expect(sql).toContain("c.status NOT IN ('archived', 'deleted')");
  });
});

describe("concurrent managedAds launches at limit - 1", () => {
  type LaunchRow = { id: string; kind: "campaign" | "boost"; existingAdSetId?: string | null; status: "reviewed" | "launching" | "ambiguous" | "launched"; resultCampaignId: string | null };

  function countedManagedAds(activeCampaignIds: Set<string>, requests: LaunchRow[]) {
    let total = activeCampaignIds.size;
    for (const r of requests) {
      const reservesCampaign = r.kind === "campaign" || (r.kind === "boost" && !r.existingAdSetId);
      const inFlight = r.status === "launching" || r.status === "ambiguous";
      const alreadyCounted = r.resultCampaignId !== null && activeCampaignIds.has(r.resultCampaignId);
      if (reservesCampaign && inFlight && !alreadyCounted) total += 1;
    }
    return total;
  }

  it("allows only one of two concurrent launches at Starter limit - 1 when serialized by the meter lock", async () => {
    const limit = planLimit("starter", "managedAds") as number; // 10
    const campaigns = new Set(Array.from({ length: limit - 1 }, (_, i) => `cmp_${i}`));
    const requests: LaunchRow[] = [
      { id: "req_a", kind: "campaign", status: "reviewed", resultCampaignId: null },
      { id: "req_b", kind: "campaign", status: "reviewed", resultCampaignId: null },
    ];

    let lockChain = Promise.resolve();
    const withMeterLock = <T>(fn: () => Promise<T>): Promise<T> => {
      const next = lockChain.then(fn, fn);
      lockChain = next.then(() => undefined, () => undefined);
      return next;
    };

    const attemptClaim = (req: LaunchRow) => withMeterLock(async () => {
      const used = countedManagedAds(campaigns, requests);
      if (exceedsLimit(used, 1, limit)) return { ok: false as const, used, limit };
      req.status = "launching";
      return { ok: true as const, used: used + 1, limit };
    });

    const [a, b] = await Promise.all([attemptClaim(requests[0]), attemptClaim(requests[1])]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect([a.ok, b.ok].filter((ok) => !ok)).toHaveLength(1);
    expect(countedManagedAds(campaigns, requests)).toBe(limit);
  });

  it("does not double-count once the campaign exists and is linked via resultCampaignId", () => {
    const campaigns = new Set(["cmp_1"]);
    const requests: LaunchRow[] = [
      { id: "req_1", kind: "campaign", status: "ambiguous", resultCampaignId: "cmp_1" },
    ];
    expect(countedManagedAds(campaigns, requests)).toBe(1);
  });
});
