import { afterEach, describe, expect, it, vi } from "vitest";

// Where the church directory is closed, the home church and church page APIs are not there at all: 404 before anyone is signed in or the database is asked.
const calls = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => { calls.push("database"); return {}; } }));
vi.mock("@/server/http", async (original) => ({ ...(await original<typeof import("@/server/http")>()), verifiedUser: async () => { calls.push("sign-in"); return "person"; }, verifyOrigin: () => {} }));
vi.mock("@/server/home-church", () => ({ churchPage: async () => ({ page: true }), homeChurch: async () => null, setHomeChurch: async () => ({ homeChurch: null }), removeHomeChurch: async () => ({ homeChurch: null }) }));

import { GET as page } from "@/app/api/account/churches/[tenantId]/route";
import { DELETE, GET, PUT } from "@/app/api/account/home-church/route";

const request = (method: string) => new Request("https://example.test/api", { method, ...(method === "PUT" ? { body: "{}" } : {}) });
const all: [string, () => Promise<Response>][] = [
  ["church page GET", () => page(request("GET"), { params: Promise.resolve({ tenantId: "00000000-0000-4000-8000-000000000000" }) })],
  ["home church GET", () => GET(request("GET"))], ["home church PUT", () => PUT(request("PUT"))], ["home church DELETE", () => DELETE(request("DELETE"))],
];
afterEach(() => { vi.unstubAllEnvs(); calls.length = 0; });

describe.each(all)("%s", (_name, call) => {
  it("answers 404 while the directory is closed, before sign-in and the database", async () => {
    vi.stubEnv("HARVEST_ENV", "production");
    expect((await call()).status).toBe(404);
    expect(calls).toEqual([]);
  });
  it("answers as usual while it is open", async () => {
    expect((await call()).status).toBe(200);
    expect(calls).toContain("sign-in");
  });
});
