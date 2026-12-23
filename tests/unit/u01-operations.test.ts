import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "../../src/db/client";

vi.mock("server-only", () => ({}));
const { forgetHealth, healthy } = await import("../../src/server/health");

const database = (execute: () => Promise<unknown>) => () => ({ execute }) as unknown as Database;
afterEach(() => { forgetHealth(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("U01-12 health check", () => {
  it("answers yes when the database answers, and reuses that answer for a minute", async () => {
    const execute = vi.fn(async () => ({}));
    const at = 1_000_000;
    expect([await healthy(database(execute), at), await healthy(database(execute), at + 1), await healthy(database(execute), at + 59_999)]).toEqual([true, true, true]);
    expect(execute).toHaveBeenCalledTimes(1);
    await healthy(database(execute), at + 60_000);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("answers no, logging a fixed line without the error, when the database fails or cannot be configured", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await healthy(database(async () => { throw new Error("host db.internal refused"); }), 1)).toBe(false);
    forgetHealth();
    expect(await healthy(() => { throw new Error("DATABASE_URL is required"); }, 1)).toBe(false);
    expect(log.mock.calls).toEqual([["health_check_failed"], ["health_check_failed"]]);
  });

  it("does not leave a second caller waiting on a first check that never finishes", async () => {
    void healthy(database(() => new Promise(() => {})), 1);
    expect(await healthy(database(async () => ({})), 2)).toBe(true);
  });

  it("answers no when the database does not answer in time", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = healthy(database(() => new Promise(() => {})), 1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await answer).toBe(false);
  });
});
