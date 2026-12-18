import { describe, expect, it } from "vitest";
import { landingPath, lastMinistryCookie, ownsMinistry, personalHomePath, type LandingMinistry } from "../../src/lib/ministry-landing";

// Synthetic memberships only. Ids are fixed so each expectation names the ministry it means.
const owned: LandingMinistry = { tenantId: "11111111-1111-4111-8111-111111111111", role: "owner", createdAt: "2026-01-02T00:00:00Z" };
const newerOwned: LandingMinistry = { tenantId: "22222222-2222-4222-8222-222222222222", role: "owner", createdAt: "2026-03-01T00:00:00Z" };
const staffOld: LandingMinistry = { tenantId: "33333333-3333-4333-8333-333333333333", role: "admin", createdAt: "2025-06-01T00:00:00Z" };
const staffNew: LandingMinistry = { tenantId: "44444444-4444-4444-8444-444444444444", role: "viewer", createdAt: "2026-05-01T00:00:00Z" };

describe("landing rule order (17 Dec 2026)", () => {
  it("opens the ministry last opened when the person still belongs to it, even ahead of an owned one", () => {
    expect(landingPath([owned, staffOld], staffOld.tenantId)).toBe(`/workspaces/${staffOld.tenantId}/home`);
  });

  it("ignores a last-opened ministry the person no longer belongs to, and falls through to the owned one", () => {
    expect(landingPath([owned, staffOld], "99999999-9999-4999-8999-999999999999")).toBe(`/workspaces/${owned.tenantId}/home`);
  });

  it("matches the last-opened id regardless of letter case", () => {
    expect(landingPath([owned], owned.tenantId.toUpperCase())).toBe(`/workspaces/${owned.tenantId}/home`);
  });

  it("lands on the owned ministry when nothing was opened last", () => {
    expect(landingPath([staffOld, owned], undefined)).toBe(`/workspaces/${owned.tenantId}/home`);
  });

  it("lands on the oldest owned ministry for an account grandfathered with several", () => {
    expect(landingPath([newerOwned, owned], "")).toBe(`/workspaces/${owned.tenantId}/home`);
  });

  it("lands on the first ministry they help as staff (oldest first) when they own none", () => {
    expect(landingPath([staffNew, staffOld], null)).toBe(`/workspaces/${staffOld.tenantId}/home`);
  });

  it("sends a person with no ministry to the free personal Home", () => {
    expect(landingPath([], undefined)).toBe(personalHomePath);
    expect(personalHomePath).toBe("/account/welcome");
  });

  it("lands every role on the ministry Home, which trims its blocks to the person's role", () => {
    for (const ministry of [owned, staffOld, staffNew]) expect(landingPath([ministry], undefined)).toBe(`/workspaces/${ministry.tenantId}/home`);
  });
});

describe("ownership and the cookie", () => {
  it("counts an owner of any ministry as owning one, and staff as not owning", () => {
    expect(ownsMinistry([staffOld, owned])).toBe(true);
    expect(ownsMinistry([staffOld, staffNew])).toBe(false);
    expect(ownsMinistry([])).toBe(false);
  });

  it("keeps the remembered-ministry cookie name stable", () => {
    expect(lastMinistryCookie).toBe("harvest_last_ministry");
  });
});
