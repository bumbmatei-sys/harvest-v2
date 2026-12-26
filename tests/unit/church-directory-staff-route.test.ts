import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ getDb: vi.fn(() => ({})), verifyOrigin: vi.fn(), getSession: vi.fn(), staffRole: vi.fn(), passed: vi.fn(() => true) }));
vi.mock("../../src/server/tenancy", async (original) => ({ ...await original<typeof import("../../src/server/tenancy")>(),
  withUser: async (_db: unknown, _user: string, run: (tx: unknown) => unknown) => run({ execute: async () => ({ rows: [{ r: mock.passed() }] }) }) }));
vi.mock("server-only", () => ({}));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => ({ api: { getSession: mock.getSession } }) }));
vi.mock("../../src/db/client", () => ({ getDb: mock.getDb }));
vi.mock("../../src/server/http", async (original) => ({ ...await original<typeof import("../../src/server/http")>(), verifyOrigin: mock.verifyOrigin }));
vi.mock("../../src/server/platform/staff", async (original) => ({ ...await original<typeof import("../../src/server/platform/staff")>(), staffRole: mock.staffRole }));

import { AccessError } from "../../src/server/permissions";
import { churchStaffResponse } from "../../src/server/platform/church-directory";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
const signedIn = { user: { id: "staff" }, session: { id: "s1" } };
const request = () => new Request("https://app.example.invalid/api/platform/churches/queue", { method: "PUT" });

it("answers 404 in production before origin, session or database work", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const run = vi.fn();
  const response = await churchStaffResponse(request(), true, run);
  expect(response.status).toBe(404);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  for (const fn of [run, mock.verifyOrigin, mock.getSession, mock.getDb, mock.staffRole]) expect(fn).not.toHaveBeenCalled();
});

it("checks the origin on writes before the session, and refuses a cross-site write", async () => {
  mock.verifyOrigin.mockImplementationOnce(() => { throw new AccessError(403, "origin"); });
  const run = vi.fn();
  expect((await churchStaffResponse(request(), true, run)).status).toBe(403);
  expect(mock.getSession).not.toHaveBeenCalled();
  await churchStaffResponse(request(), false, vi.fn());
  expect(mock.verifyOrigin).toHaveBeenCalledTimes(1);
});

it("needs a session, then the staff admin role, then the second check in this session", async () => {
  const run = vi.fn(async () => ({ ok: true }));
  mock.getSession.mockResolvedValueOnce(null);
  expect((await churchStaffResponse(request(), true, run)).status).toBe(401);

  for (const role of [null, "helper"]) {
    mock.getSession.mockResolvedValueOnce(signedIn);
    mock.staffRole.mockResolvedValueOnce(role);
    // Not a staff admin: a neutral 404, and the second check is never asked, so staff status isn't revealed.
    expect((await churchStaffResponse(request(), true, run)).status).toBe(404);
  }
  expect(mock.passed).not.toHaveBeenCalled();

  mock.getSession.mockResolvedValueOnce(signedIn);
  mock.staffRole.mockResolvedValueOnce("admin");
  mock.passed.mockReturnValueOnce(false);
  const unchecked = await churchStaffResponse(request(), true, run);
  expect(unchecked.status).toBe(401);
  expect(await unchecked.json()).toMatchObject({ details: { code: "REAUTH_REQUIRED" } });
  expect(run).not.toHaveBeenCalled();

  for (const role of ["admin", "owner"]) {
    mock.getSession.mockResolvedValueOnce(signedIn);
    mock.staffRole.mockResolvedValueOnce(role);
    const ok = await churchStaffResponse(request(), true, run);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
  }
  expect(run).toHaveBeenCalledWith(expect.anything(), "staff");
});
