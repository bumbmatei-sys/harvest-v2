import { afterEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ getDb: vi.fn(() => ({})), verifyOrigin: vi.fn(), getSession: vi.fn(), staffRole: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => ({ api: { getSession: mock.getSession } }) }));
vi.mock("../../src/db/client", () => ({ getDb: mock.getDb }));
vi.mock("../../src/server/http", async (original) => ({ ...await original<typeof import("../../src/server/http")>(), verifyOrigin: mock.verifyOrigin }));
vi.mock("../../src/server/platform/staff", async (original) => ({ ...await original<typeof import("../../src/server/platform/staff")>(), staffRole: mock.staffRole }));

import { AccessError } from "../../src/server/permissions";
import { churchStaffResponse } from "../../src/server/platform/church-directory";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
const now = new Date("2026-12-03T12:00:00Z");
const fresh = { user: { id: "staff" }, session: { createdAt: new Date(now.getTime() - 5 * 60_000) } };
const request = () => new Request("https://app.example.invalid/api/platform/churches/queue", { method: "PUT" });

it("answers 404 in production before origin, session or database work", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const run = vi.fn();
  const response = await churchStaffResponse(request(), true, run, () => now);
  expect(response.status).toBe(404);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  for (const fn of [run, mock.verifyOrigin, mock.getSession, mock.getDb, mock.staffRole]) expect(fn).not.toHaveBeenCalled();
});

it("checks the origin on writes before the session, and refuses a cross-site write", async () => {
  mock.verifyOrigin.mockImplementationOnce(() => { throw new AccessError(403, "origin"); });
  const run = vi.fn();
  expect((await churchStaffResponse(request(), true, run, () => now)).status).toBe(403);
  expect(mock.getSession).not.toHaveBeenCalled();
  await churchStaffResponse(request(), false, vi.fn(), () => now);
  expect(mock.verifyOrigin).toHaveBeenCalledTimes(1);
});

it("needs a session, then the staff admin role, then a sign-in within 15 minutes", async () => {
  const run = vi.fn(async () => ({ ok: true }));
  mock.getSession.mockResolvedValueOnce(null);
  expect((await churchStaffResponse(request(), true, run, () => now)).status).toBe(401);

  for (const role of [null, "reviewer"]) {
    mock.getSession.mockResolvedValueOnce({ ...fresh, session: { createdAt: new Date(0) } });
    mock.staffRole.mockResolvedValueOnce(role);
    // Not a staff admin: a neutral 404, even with a stale sign-in, so staff status isn't revealed.
    expect((await churchStaffResponse(request(), true, run, () => now)).status).toBe(404);
  }

  mock.getSession.mockResolvedValueOnce({ ...fresh, session: { createdAt: new Date(now.getTime() - 16 * 60_000) } });
  mock.staffRole.mockResolvedValueOnce("admin");
  const stale = await churchStaffResponse(request(), true, run, () => now);
  expect(stale.status).toBe(401);
  expect(await stale.json()).toMatchObject({ details: { code: "REAUTH_REQUIRED" } });
  expect(run).not.toHaveBeenCalled();

  mock.getSession.mockResolvedValueOnce(fresh);
  mock.staffRole.mockResolvedValueOnce("admin");
  const ok = await churchStaffResponse(request(), true, run, () => now);
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({ ok: true });
  expect(run).toHaveBeenCalledWith(expect.anything(), "staff");
});
