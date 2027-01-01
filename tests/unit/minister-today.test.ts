import { afterEach, expect, it, vi } from "vitest";

const save = vi.fn(async () => ({}));
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/http", () => ({ errorResponse: () => new Response(null, { status: 500 }), verifiedUser: async () => "person", verifyOrigin: () => undefined }));
vi.mock("@/server/minister-profile", () => ({ getMinisterProfile: vi.fn(), removeMinisterProfile: vi.fn(), ministerDirectoryEnabled: () => true, saveMinisterProfile: save }));
vi.mock("@/server/request-json", () => ({ readPersonalJson: async () => ({}) }));
vi.mock("@/server/page-zone", () => ({ pageZone: async () => "America/New_York" }));

afterEach(() => vi.useRealTimers());

it("judges 'available until' by the person's day, as the form offered it, not the server's", async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2027-01-02T03:00:00Z"));
  const { PUT } = await import("../../src/app/api/account/minister-profile/route");
  await PUT(new Request("https://app.example.test/api/account/minister-profile", { method: "PUT" }));
  expect(save).toHaveBeenCalledWith({}, "person", {}, "2027-01-01");
});
