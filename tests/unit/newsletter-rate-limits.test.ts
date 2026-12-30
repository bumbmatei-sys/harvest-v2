import { describe, expect, it, vi } from "vitest";
import { AccessError } from "../../src/server/permissions";
import {
  checkNewsletterDomainQuota,
  checkNewsletterRateLimit,
  domainLimitForPlan,
  NEWSLETTER_DOMAIN_LIMITS,
  NEWSLETTER_RATE_LIMITS,
} from "../../src/server/newsletter-campaigns/rate-limits";

vi.mock("../../src/server/plans", () => ({
  ministryPlan: vi.fn(),
}));

import { ministryPlan } from "../../src/server/plans";

const tenantId = "00000000-0000-4000-8000-000000000001";

describe("NEWSLETTER_DOMAIN_LIMITS", () => {
  it("matches the founder-approved 0/1/3/5 plan limits", () => {
    expect(NEWSLETTER_DOMAIN_LIMITS).toEqual({
      free: 0,
      starter: 1,
      pro: 3,
      organization: 5,
    });
    expect(domainLimitForPlan("free")).toBe(0);
    expect(domainLimitForPlan("starter")).toBe(1);
    expect(domainLimitForPlan("pro")).toBe(3);
    expect(domainLimitForPlan("organization")).toBe(5);
  });

  it("defines the expected hourly rate limits", () => {
    expect(NEWSLETTER_RATE_LIMITS.domainRegister).toMatchObject({ limit: 5, windowSeconds: 3600 });
    expect(NEWSLETTER_RATE_LIMITS.domainVerify).toMatchObject({ limit: 5, windowSeconds: 3600 });
    expect(NEWSLETTER_RATE_LIMITS.domainReissue).toMatchObject({ limit: 5, windowSeconds: 3600 });
    expect(NEWSLETTER_RATE_LIMITS.domainRevoke).toMatchObject({ limit: 5, windowSeconds: 3600 });
    expect(NEWSLETTER_RATE_LIMITS.identityCreate).toMatchObject({ limit: 10, windowSeconds: 3600 });
    expect(NEWSLETTER_RATE_LIMITS.sendTest).toMatchObject({ limit: 10, windowSeconds: 3600 });
  });
});

describe("checkNewsletterRateLimit", () => {
  it("allows when newsletter_sender_rate_check returns true", async () => {
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [{ allowed: true }] }) };
    await expect(checkNewsletterRateLimit(tx, tenantId, "domainRegister")).resolves.toBeUndefined();
    expect(tx.execute).toHaveBeenCalledTimes(1);
  });

  it("throws 429 RATE_LIMITED when exhausted", async () => {
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [{ allowed: false }] }) };
    await expect(checkNewsletterRateLimit(tx, tenantId, "sendTest")).rejects.toMatchObject({
      status: 429,
      details: { code: "RATE_LIMITED", action: "send_test", limit: 10, windowSeconds: 3600 },
    });
  });

  it("fails closed with 429 when RPC returns no rows", async () => {
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
    await expect(checkNewsletterRateLimit(tx, tenantId, "domainVerify")).rejects.toBeInstanceOf(AccessError);
    await expect(checkNewsletterRateLimit(tx, tenantId, "domainVerify")).rejects.toMatchObject({ status: 429 });
  });
});

describe("checkNewsletterDomainQuota", () => {
  it("refuses Free plan (0 domains) with 403 plan_limit", async () => {
    vi.mocked(ministryPlan).mockResolvedValue({ plan: "free", override: null });
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [{ n: 0 }] }) } as never;
    await expect(checkNewsletterDomainQuota(tx, tenantId)).rejects.toMatchObject({
      status: 403,
      details: { reason: "plan_limit", code: "DOMAIN_QUOTA_EXCEEDED", plan: "free", limit: 0, used: 0 },
    });
  });

  it("allows Starter with 0 used and refuses with 1 used", async () => {
    vi.mocked(ministryPlan).mockResolvedValue({ plan: "starter", override: null });
    const txOk = { execute: vi.fn().mockResolvedValue({ rows: [{ n: 0 }] }) } as never;
    await expect(checkNewsletterDomainQuota(txOk, tenantId)).resolves.toEqual({ plan: "starter", limit: 1, used: 0 });

    const txFull = { execute: vi.fn().mockResolvedValue({ rows: [{ n: 1 }] }) } as never;
    await expect(checkNewsletterDomainQuota(txFull, tenantId)).rejects.toMatchObject({
      status: 403,
      details: { reason: "plan_limit", plan: "starter", limit: 1, used: 1 },
    });
  });

  it("enforces Pro (3) and Max/organization (5) quotas", async () => {
    vi.mocked(ministryPlan).mockResolvedValue({ plan: "pro", override: null });
    await expect(
      checkNewsletterDomainQuota({ execute: vi.fn().mockResolvedValue({ rows: [{ n: 2 }] }) } as never, tenantId),
    ).resolves.toEqual({ plan: "pro", limit: 3, used: 2 });
    await expect(
      checkNewsletterDomainQuota({ execute: vi.fn().mockResolvedValue({ rows: [{ n: 3 }] }) } as never, tenantId),
    ).rejects.toMatchObject({ status: 403, details: { reason: "plan_limit", limit: 3 } });

    vi.mocked(ministryPlan).mockResolvedValue({ plan: "organization", override: null });
    await expect(
      checkNewsletterDomainQuota({ execute: vi.fn().mockResolvedValue({ rows: [{ n: 4 }] }) } as never, tenantId),
    ).resolves.toEqual({ plan: "organization", limit: 5, used: 4 });
    await expect(
      checkNewsletterDomainQuota({ execute: vi.fn().mockResolvedValue({ rows: [{ n: 5 }] }) } as never, tenantId),
    ).rejects.toMatchObject({ status: 403, details: { reason: "plan_limit", limit: 5 } });
  });

  it("bypasses quota when staff override all_features is set", async () => {
    vi.mocked(ministryPlan).mockResolvedValue({ plan: "free", override: "all_features" });
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [{ n: 10 }] }) } as never;
    await expect(checkNewsletterDomainQuota(tx, tenantId)).resolves.toEqual({ plan: "free", limit: 0, used: 10 });
  });

  it("does not throw when enforce is false", async () => {
    vi.mocked(ministryPlan).mockResolvedValue({ plan: "free", override: null });
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [{ n: 2 }] }) } as never;
    await expect(checkNewsletterDomainQuota(tx, tenantId, { enforce: false })).resolves.toEqual({
      plan: "free",
      limit: 0,
      used: 2,
    });
  });
});
