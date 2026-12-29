import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database, Transaction } from "../../src/db/client";
import { AccessError } from "../../src/server/permissions";
import type { AdsDeps } from "../../src/server/ads/registry";

const withTenantMock = vi.fn();

vi.mock("../../src/server/tenancy", () => ({
  withTenant: (...args: unknown[]) => withTenantMock(...args),
}));

import { withAds } from "../../src/server/ads/access";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const ENABLED_DEPS: AdsDeps = {
  enabled: true,
  features: {},
  provider: () => { throw new Error("not used"); },
  now: () => new Date("2026-12-29T00:00:00Z"),
};
const fakeDb = {} as Database;
const fakeTx = {} as Transaction;

describe("withAds authorization error handling", () => {
  beforeEach(() => {
    withTenantMock.mockReset();
  });

  it("masks cross-tenant / non-member 403 from withTenant as 404 workspaceUnavailable", async () => {
    withTenantMock.mockRejectedValueOnce(new AccessError(403, "Workspace access denied", { code: "NOT_A_MEMBER" }));

    await expect(
      withAds(fakeDb, USER_ID, WORKSPACE_ID, ENABLED_DEPS, async () => "should-not-run"),
    ).rejects.toMatchObject({
      status: 404,
      details: undefined,
    });
  });

  it("masks any pre-authorization 403 as 404 even if details carry plan_limit", async () => {
    withTenantMock.mockRejectedValueOnce(new AccessError(403, "Forged", { reason: "plan_limit", meter: "managedAds" }));

    await expect(
      withAds(fakeDb, USER_ID, WORKSPACE_ID, ENABLED_DEPS, async () => "should-not-run"),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it("preserves 403 plan_limit refusal once tenant access has passed", async () => {
    const planError = new AccessError(403, "Plan limit reached", {
      reason: "plan_limit",
      meter: "managedAds",
      limit: 10,
      used: 10,
    });
    withTenantMock.mockImplementationOnce(async (_db, _user, tenant, _perm, run) => run(fakeTx, tenant, "admin"));

    await expect(
      withAds(fakeDb, USER_ID, WORKSPACE_ID, ENABLED_DEPS, async () => {
        throw planError;
      }),
    ).rejects.toBe(planError);

    try {
      withTenantMock.mockImplementationOnce(async (_db, _user, tenant, _perm, run) => run(fakeTx, tenant, "admin"));
      await withAds(fakeDb, USER_ID, WORKSPACE_ID, ENABLED_DEPS, async () => {
        throw planError;
      });
    } catch (error) {
      expect(error).toBeInstanceOf(AccessError);
      expect((error as AccessError).status).toBe(403);
      expect((error as AccessError).details).toEqual({
        reason: "plan_limit",
        meter: "managedAds",
        limit: 10,
        used: 10,
      });
    }
  });

  it("preserves 403 plan_feature refusal once tenant access has passed", async () => {
    const featureError = new AccessError(403, "Feature unavailable on current plan", {
      reason: "plan_feature",
      meter: "managedAds",
    });
    withTenantMock.mockImplementationOnce(async (_db, _user, tenant, _perm, run) => run(fakeTx, tenant, "owner"));

    await expect(
      withAds(fakeDb, USER_ID, WORKSPACE_ID, ENABLED_DEPS, async () => {
        throw featureError;
      }),
    ).rejects.toMatchObject({
      status: 403,
      details: { reason: "plan_feature", meter: "managedAds" },
    });
  });

  it("still masks non-plan 403 thrown inside callback (e.g. non-owner rawTargeting) as 404", async () => {
    withTenantMock.mockImplementationOnce(async (_db, _user, tenant, _perm, run) => run(fakeTx, tenant, "admin"));

    await expect(
      withAds(fakeDb, USER_ID, WORKSPACE_ID, ENABLED_DEPS, async () => {
        throw new AccessError(403, "You do not have permission to do that");
      }),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});
