import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  failCommunities: false,
  failPosts: false,
  failDocs: false,
}));

vi.mock("@/server/tenancy", () => ({
  withTenant: async (_db: unknown, _user: string, _tenantId: string, _perm: string, fn: (tx: unknown, id: string) => unknown) =>
    fn({ select: () => ({ from: () => ({ where: async () => [{ organizations: false, pipelines: false }] }) }) }, "11111111-1111-4111-8111-111111111111"),
}));
vi.mock("@/server/contacts", () => ({ searchContactsByName: async () => ({ rows: [{ id: "p-1", name: "Lantern Person" }] }) }));
vi.mock("@/server/companies", () => ({ searchCompaniesByName: async () => ({ rows: [] }) }));
vi.mock("@/server/crm-tasks", () => ({ listTasks: async () => ({ tasks: [] }) }));
vi.mock("@/server/docs", () => ({
  listDocs: async () => {
    if (state.failDocs) throw new Error("docs down");
    return { docs: [{ id: "d-1", title: "Lantern Doc" }] };
  },
}));
vi.mock("@/server/files/service", () => ({ listFiles: async () => [] }));
vi.mock("@/server/campaigns", () => ({ searchCampaignsByName: async () => ({ rows: [] }) }));
vi.mock("@/server/crm-deals", () => ({ searchDealsByName: async () => ({ rows: [] }) }));
vi.mock("@/server/crm-forms", () => ({ listCrmForms: async () => [] }));
vi.mock("@/server/events", () => ({ searchEvents: async () => [] }));
vi.mock("@/server/community-search", () => ({
  searchWorkspaceCommunities: async () => {
    if (state.failCommunities) throw new Error("communities down");
    return [{ id: "c-1", slug: "lantern-circle", name: "Lantern Circle" }];
  },
  searchWorkspaceCommunityPosts: async () => {
    if (state.failPosts) throw new Error("community posts down");
    return [{ id: "post-1", slug: "lantern-circle", title: "Lantern welcome" }];
  },
}));

import { AccessError } from "@/server/permissions";
import { phoneSearchKinds, searchWorkspaceRecordsWithStatus } from "@/server/phone-search";
import { recordKindApp } from "@/lib/phone-apps";

describe("U03-08 phone search resilience and kinds", () => {
  beforeEach(() => {
    state.failCommunities = false;
    state.failPosts = false;
    state.failDocs = false;
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("includes community and communityPost in kinds and app presentation map", () => {
    expect(phoneSearchKinds).toContain("community");
    expect(phoneSearchKinds).toContain("communityPost");
    expect(recordKindApp.community).toBe("communities");
    expect(recordKindApp.communityPost).toBe("communities");
  });

  it("returns failed: false when all sources succeed", async () => {
    const { hits, failed } = await searchWorkspaceRecordsWithStatus({} as never, "u-1", "11111111-1111-4111-8111-111111111111", "Lantern");
    expect(failed).toBe(false);
    expect(hits.map((h) => h.kind).sort()).toEqual(["community", "communityPost", "doc", "person"]);
  });

  it("keeps other results and sets failed: true when a source throws an unexpected error", async () => {
    const errorLog = vi.spyOn(console, "error");
    state.failCommunities = true;
    state.failDocs = true;
    const { hits, failed } = await searchWorkspaceRecordsWithStatus({} as never, "u-1", "11111111-1111-4111-8111-111111111111", "Lantern");
    expect(failed).toBe(true);
    expect(hits.map((h) => h.kind).sort()).toEqual(["communityPost", "person"]);
    expect(hits.find((h) => h.kind === "communityPost")).toEqual({
      id: "post-1",
      kind: "communityPost",
      title: "Lantern welcome",
      href: "/communities/lantern-circle/posts/post-1",
    });
    expect(errorLog).toHaveBeenCalledWith("workspace search source failed: communities");
    expect(errorLog).toHaveBeenCalledWith("workspace search source failed: docs");
    expect(errorLog.mock.calls.flat().join(" ")).not.toContain("Lantern");
    expect(errorLog.mock.calls.flat().join(" ")).not.toContain("docs down");
  });

  it("keeps communities and other records and sets failed: true when community post search fails", async () => {
    const errorLog = vi.spyOn(console, "error");
    state.failPosts = true;
    const { hits, failed } = await searchWorkspaceRecordsWithStatus({} as never, "u-1", "11111111-1111-4111-8111-111111111111", "Lantern");
    expect(failed).toBe(true);
    expect(hits.map((h) => h.kind).sort()).toEqual(["community", "doc", "person"]);
    expect(hits.find((h) => h.kind === "community")).toEqual({
      id: "c-1",
      kind: "community",
      title: "Lantern Circle",
      href: "/communities/lantern-circle",
    });
    expect(errorLog).toHaveBeenCalledWith("workspace search source failed: communityPosts");
    expect(errorLog.mock.calls.flat().join(" ")).not.toContain("Lantern");
  });

  it("treats AccessError 403/404 as permission omission (failed: false)", async () => {
    const docs = await import("@/server/docs");
    vi.spyOn(docs, "listDocs").mockRejectedValueOnce(new AccessError(403, "Forbidden"));
    const errorLog = vi.spyOn(console, "error");
    const { hits, failed } = await searchWorkspaceRecordsWithStatus({} as never, "u-1", "11111111-1111-4111-8111-111111111111", "Lantern");
    expect(failed).toBe(false);
    expect(hits.map((h) => h.kind).sort()).toEqual(["community", "communityPost", "person"]);
    expect(errorLog).not.toHaveBeenCalled();
  });
});
