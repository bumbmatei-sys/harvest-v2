import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), list: vi.fn(), db: {} }));
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => mocks.db }));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@/server/http", async (original) => ({ ...(await original<typeof import("../../src/server/http")>()), verifiedUser: mocks.user }));
vi.mock("@/server/crm-inactivity", async (original) => ({ ...(await original<typeof import("../../src/server/crm-inactivity")>()), listInactiveContacts: mocks.list }));
import { GET } from "../../src/app/api/workspaces/[tenantId]/crm/inactive-contacts/route";
import { listInactiveContacts } from "../../src/server/crm-inactivity";

const tenant = "00000000-0000-4000-8000-000000000001";
const call = (query = "") => GET(new Request(`https://example.test/api/workspaces/${tenant}/crm/inactive-contacts${query}`), { params: Promise.resolve({ tenantId: tenant }) });

it("forwards the verified user, ministry and page and returns a private, uncached list", async () => {
  mocks.user.mockResolvedValue("verified-user");
  mocks.list.mockResolvedValue({ contacts: [], total: 0, page: 2, hasMore: false });
  const response = await call("?page=2");
  expect(mocks.list).toHaveBeenCalledWith(mocks.db, "verified-user", tenant, "2");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ contacts: [], total: 0, page: 2, hasMore: false });
});

it("answers 400 to a malformed page before reading anything", async () => {
  mocks.user.mockResolvedValue("verified-user");
  const actual = await vi.importActual<typeof import("../../src/server/crm-inactivity")>("../../src/server/crm-inactivity");
  mocks.list.mockImplementation(actual.listInactiveContacts);
  for (const page of ["0", "abc", "1.5", "10001"]) expect((await call(`?page=${page}`)).status).toBe(400);
  expect(listInactiveContacts).toBe(mocks.list);
});
