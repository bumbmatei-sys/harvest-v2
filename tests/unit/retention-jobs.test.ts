import { describe, expect, it, vi } from "vitest";
import { runRetentionWorker } from "../../src/server/retention-jobs";

function fakePool(options: { expireThrows?: boolean } = {}) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("current_user")) return { rows: [{ name: "harvest_worker", rolsuper: false, rolbypassrls: false }] };
    if (sql.includes("retention_run_rule")) return { rows: [{ outcome: { rule: "r", durationMs: 1, deleted: 0, anonymised: 0, flagged: 0, errorCode: null } }] };
    if (sql.includes("restore_journal_expire")) {
      if (options.expireThrows) throw new Error("expiry failed");
      return { rows: [{ n: 3 }] };
    }
    if (sql.includes("retention_job_health")) return { rows: [] };
    return { rows: [{ ok: true }] };
  });
  return {
    query,
    on: vi.fn(),
    end: vi.fn(async () => undefined),
  };
}

describe("runRetentionWorker restore_journal_expiry alerting", () => {
  it("stays a no-op when RETENTION_JOBS_ENABLED is not 1", async () => {
    const openPool = vi.fn();
    const output = { log: vi.fn(), error: vi.fn() };
    const code = await runRetentionWorker("run", { NODE_ENV: "test" }, openPool as never, output);
    expect(code).toBe(0);
    expect(openPool).not.toHaveBeenCalled();
  });

  it("alerts via sendAlert, marks health unhealthy, and exits 1 when restore_journal_expire throws", async () => {
    const pool = fakePool({ expireThrows: true });
    const logs: string[] = [];
    const output = { log: (m: string) => logs.push(m), error: vi.fn() };
    const sendAlert = vi.fn(async () => undefined);

    const code = await runRetentionWorker(
      "run",
      { NODE_ENV: "test", RETENTION_JOBS_ENABLED: "1", WORKER_DATABASE_URL: "postgres://worker:pw@localhost/harvest" },
      (() => pool) as never,
      output,
      sendAlert,
    );

    expect(code).toBe(1);
    expect(output.error).not.toHaveBeenCalled();
    expect(sendAlert).toHaveBeenCalledTimes(1);
    expect(sendAlert).toHaveBeenCalledWith({
      rule: "restore_journal_expiry",
      reason: "failed",
      errorCode: "database_error",
    });
    const summary = JSON.parse(logs[0]);
    expect(summary.healthy).toBe(false);
    expect(summary.alertFailed).toBe(false);
    expect(summary.rules).toContainEqual({
      rule: "restore_journal_expiry",
      lastRunAt: null,
      errorCode: "database_error",
      stale: false,
      healthy: false,
    });
    expect(summary.runs).toContainEqual(expect.objectContaining({
      rule: "restore_journal_expiry",
      errorCode: "database_error",
    }));
  });

  it("catches sendAlert errors cleanly without masking the restore_journal_expiry failure", async () => {
    const pool = fakePool({ expireThrows: true });
    const logs: string[] = [];
    const output = { log: (m: string) => logs.push(m), error: vi.fn() };
    const sendAlert = vi.fn(async () => { throw new Error("webhook down"); });

    const code = await runRetentionWorker(
      "run",
      { NODE_ENV: "test", RETENTION_JOBS_ENABLED: "1", WORKER_DATABASE_URL: "postgres://worker:pw@localhost/harvest" },
      (() => pool) as never,
      output,
      sendAlert,
    );

    expect(code).toBe(1);
    expect(output.error).not.toHaveBeenCalled();
    expect(sendAlert).toHaveBeenCalledTimes(1);
    const summary = JSON.parse(logs[0]);
    expect(summary.healthy).toBe(false);
    expect(summary.alertFailed).toBe(true);
    expect(summary.rules).toContainEqual({
      rule: "restore_journal_expiry",
      lastRunAt: null,
      errorCode: "database_error",
      stale: false,
      healthy: false,
    });
    expect(summary.runs).toContainEqual(expect.objectContaining({
      rule: "restore_journal_expiry",
      errorCode: "database_error",
    }));
  });
});
