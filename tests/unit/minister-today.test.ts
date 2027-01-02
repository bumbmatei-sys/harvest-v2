import { afterEach, expect, it, vi } from "vitest";

const save = vi.fn(async () => ({}));
let chosen: { timeZone: string | null }[] = [];
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/tenancy", () => ({ withUser: async () => chosen }));
vi.mock("@/server/http", () => ({ errorResponse: () => new Response(null, { status: 500 }), verifiedUser: async () => "person", verifyOrigin: () => undefined }));
vi.mock("@/server/minister-profile", () => ({ getMinisterProfile: vi.fn(), removeMinisterProfile: vi.fn(), ministerDirectoryEnabled: () => true, saveMinisterProfile: save }));
vi.mock("@/server/request-json", () => ({ readPersonalJson: async () => ({}) }));

afterEach(() => { vi.useRealTimers(); save.mockClear(); });

it.each([
  ["the device's zone", [], "harvest-tz=America%2FNew_York", "2027-01-01"],
  ["the chosen zone before the device's", [{ timeZone: "Asia/Tokyo" }], "harvest-tz=America%2FNew_York", "2027-01-02"],
  ["UTC while neither is known", [{ timeZone: null }], "harvest-tz=nowhere", "2027-01-02"],
])("judges 'available until' by the person's day: %s", async (_, rows, cookie, today) => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2027-01-02T03:00:00Z"));
  chosen = rows;
  const { PUT } = await import("../../src/app/api/account/minister-profile/route");
  expect((await PUT(new Request("https://app.example.test/api/account/minister-profile", { method: "PUT", headers: { cookie } }))).status).toBe(200);
  expect(save).toHaveBeenCalledWith({}, "person", {}, today);
});
