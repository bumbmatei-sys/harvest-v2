import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessError } from "../../src/server/permissions";
import { testCampaign } from "../../src/server/newsletter-campaigns/campaigns";

const tenantId = "00000000-0000-4000-8000-000000000001";
const campaignId = "00000000-0000-4000-8000-000000000002";
const senderId = "00000000-0000-4000-8000-000000000003";
const replyToId = "00000000-0000-4000-8000-000000000004";
const domainId = "00000000-0000-4000-8000-000000000005";

const fakeRole = { current: "owner" };
const fakeRateAllowed = { current: true };
const fakeTenantStatus = { current: "active" as "active" | "paused" | "suspended" };

function makeTx() {
  const selectQueue = [
    // newsletterSesTenants
    [{ sendingStatus: fakeTenantStatus.current, sesTenantName: `harvest-${tenantId}` }],
    // campaigns
    [{ id: campaignId, tenantId, name: "Weekly", version: 1, revision: 1, state: "draft" }],
    // revisions
    [{ tenantId, campaignId, revision: 1, subject: "Hello", preheader: "Sub", senderId, replyToId, content: [] }],
    // listPins
    [],
    // segmentPins
    [],
  ];
  return {
    select: vi.fn(() => {
      const next = selectQueue.shift() ?? [];
      const chain: Record<string, unknown> = {
        from: () => chain,
        where: () => chain,
        orderBy: () => Promise.resolve(next),
        for: () => Promise.resolve(next),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(next).then(resolve),
      };
      return chain;
    }),
    execute: vi.fn().mockImplementation(() => Promise.resolve({ rows: [{ allowed: fakeRateAllowed.current }] })),
  };
}

vi.mock("../../src/server/newsletter-campaigns/access", async () => {
  const { z } = await import("zod");
  return {
    withNewsletter: vi.fn(async (_db: unknown, _actor: string, _ws: string, _perm: string, run: (tx: unknown, t: string, r: string, a: string) => unknown) =>
      run(makeTx(), tenantId, fakeRole.current, "owner")),
    campaignPreview: vi.fn().mockResolvedValue({ html: "<p>Hi</p>", text: "Hi" }),
    conflict: (code: string) => new AccessError(409, code, { code }),
    unavailable: () => new AccessError(404, "unavailable"),
    audit: vi.fn(),
    countsClicks: vi.fn().mockResolvedValue(false),
    digest: vi.fn(),
    id: (v: string) => v,
    pageInput: { parse: (v: unknown) => v },
    version: z.number().int().positive().max(2_147_483_646),
  };
});

vi.mock("../../src/server/newsletter-campaigns/identities", () => ({
  identity: vi.fn(async (_tx: unknown, _tenant: string, targetId: string) => ({
    identity: {
      id: targetId,
      address: targetId === senderId ? "news@example.org" : "reply@example.org",
      displayName: targetId === senderId ? "Harvest" : null,
      purpose: targetId === senderId ? "sender" : "reply-to",
      enabled: true,
      ownershipVerified: true,
      version: 1,
    },
    domain: {
      id: domainId,
      domain: "example.org",
      revokedAt: null,
      sendingStatus: "active",
      checkedAt: new Date(),
      ownership: true,
      spf: true,
      dkim: true,
      bounce: true,
      dmarc: true,
      version: 1,
    },
  })),
  assertVerified: vi.fn(),
}));

const stagingEnv = {
  HARVEST_ENV: "staging",
  VERCEL_ENV: "preview",
  EMAIL_LIVE_STAGING: "1",
  EMAIL_STAGING_ALLOWLIST: "founder@example.org",
  SES_ACCESS_KEY_ID: "AKIAFAKEKEY000000001",
  SES_SECRET_ACCESS_KEY: "super-secret-value-never-leak",
  SES_REGION: "us-east-1",
  SES_FROM_ADDRESS: "news@example.org",
  SES_CONFIGURATION_SET: "harvest-staging",
};

describe("testCampaign staging SES guard", () => {
  beforeEach(() => {
    fakeRole.current = "owner";
    fakeRateAllowed.current = true;
    fakeTenantStatus.current = "active";
  });

  it("fails closed in production when LIVE_NEWSLETTER_ENABLED is false", async () => {
    const prodEnv = { ...stagingEnv, NODE_ENV: "production", HARVEST_ENV: "production", VERCEL_ENV: "production", EMAIL_LIVE_STAGING: "0" };
    await expect(testCampaign({} as never, "u1", tenantId, campaignId, "founder@example.org", prodEnv))
      .rejects.toMatchObject({ status: 403, details: { code: "SENDING_DISABLED" } });
  });

  it("refuses non-owner callers in staging", async () => {
    fakeRole.current = "admin";
    await expect(testCampaign({} as never, "u1", tenantId, campaignId, "founder@example.org", stagingEnv))
      .rejects.toMatchObject({ status: 403, details: { code: "OWNER_ONLY" } });
  });

  it("refuses recipients outside EMAIL_STAGING_ALLOWLIST", async () => {
    await expect(testCampaign({} as never, "u1", tenantId, campaignId, "other@example.org", stagingEnv))
      .rejects.toMatchObject({ status: 403, details: { code: "RECIPIENT_NOT_ALLOWLISTED" } });
  });

  it("refuses when hourly send-test rate limit is exhausted", async () => {
    fakeRateAllowed.current = false;
    await expect(testCampaign({} as never, "u1", tenantId, campaignId, "founder@example.org", stagingEnv))
      .rejects.toMatchObject({ status: 429, details: { code: "RATE_LIMITED" } });
  });

  it("refuses when tenant sending status is paused or suspended", async () => {
    fakeTenantStatus.current = "suspended";
    await expect(testCampaign({} as never, "u1", tenantId, campaignId, "founder@example.org", stagingEnv))
      .rejects.toMatchObject({ status: 403, details: { code: "TENANT_SENDING_PAUSED" } });
  });

  it("sends via SES staging transport and returns messageId without leaking secrets", async () => {
    const transport = vi.fn().mockResolvedValue(new Response(JSON.stringify({ MessageId: "ses-msg-123" }), { status: 200 }));
    const res = await testCampaign({} as never, "u1", tenantId, campaignId, "founder@example.org", stagingEnv, transport);
    expect(res).toEqual({ test: true, mailbox: "ses_staging", messageId: "ses-msg-123" });
    expect(transport).toHaveBeenCalledTimes(1);
    const bodyText = String(transport.mock.calls[0]?.[1]?.body ?? "");
    expect(bodyText).toContain("founder@example.org");
    expect(bodyText).not.toContain("super-secret-value-never-leak");
    expect(JSON.stringify(res)).not.toContain("super-secret-value-never-leak");
  });

  it("hides raw AWS errors when staging transport fails", async () => {
    const transport = vi.fn().mockResolvedValue(new Response("secret-aws-internal-detail", { status: 500 }));
    try {
      await testCampaign({} as never, "u1", tenantId, campaignId, "founder@example.org", stagingEnv, transport);
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AccessError);
      expect((err as AccessError).status).toBe(502);
      expect((err as AccessError).message).not.toContain("secret-aws-internal-detail");
      expect((err as AccessError).message).not.toContain("super-secret-value-never-leak");
    }
  });
});
