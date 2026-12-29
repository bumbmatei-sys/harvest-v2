import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestKeyProvider, useKeyProvider } from "../../src/server/connect-key-provider";
import { runSocialAutoDm } from "../../src/server/social/auto-dm-worker";
import { credentialBinding, sealCredential } from "../../src/server/social/credential-envelope";
import type { AutoDmEvidence } from "../../src/server/social/auto-dm-contract";
import type { SocialProvider, SocialSender } from "../../src/server/social/port";

const RECIPIENT_KEY = Buffer.alloc(32, 7);
const TENANT_A = "00000000-0000-4000-8000-00000000000a";
const TENANT_B = "00000000-0000-4000-8000-00000000000b";
const CONN_A = "10000000-0000-4000-8000-00000000000a";
const CONN_B = "10000000-0000-4000-8000-00000000000b";

function hashRecipient(tenantId: string, connectionId: string, recipientRef: string) {
  return createHmac("sha256", RECIPIENT_KEY)
    .update(JSON.stringify([tenantId, connectionId, recipientRef]))
    .digest("hex");
}

function makeJob(overrides: Partial<Record<string, unknown>> = {}) {
  const tenantId = (overrides.tenant_id as string) ?? TENANT_A;
  const connectionId = (overrides.connection_id as string) ?? CONN_A;
  const nowIso = "2026-12-29T10:00:00.000Z";
  return {
    tenant_id: tenantId,
    id: (overrides.id as string) ?? "20000000-0000-4000-8000-000000000001",
    connection_id: connectionId,
    lease: "30000000-0000-4000-8000-000000000001",
    state: "leased" as const,
    event_type: "message.received" as const,
    subject_ref: "conv-1",
    activity_ref: "msg-1",
    occurred_at: nowIso,
    platform: "instagram" as const,
    external_account_ref: "ig-acct-1",
    credential_envelope: sealCredential({ secret: "fake-token" }, credentialBinding(tenantId, connectionId)),
    published_post_ref: null,
    rule: {
      name: "Greeting",
      trigger: "dm",
      match: { mode: "contains", keywords: ["hello"], stop: ["stop"] },
      serviceOnly: true,
      response: { text: "Hi there!" },
    },
    provider_post_ref: null,
    step: "primary" as const,
    prefix: null,
    policy_revision: 1,
    timezone: "UTC",
    hours: [{ day: 2, start: "00:00", end: "23:59" }],
    away_template: null,
    file_id: null,
    file_key: null,
    file_mime: null,
    file_size: null,
    ...overrides,
  };
}

function makeFakeProvider(evidenceByActivity: Record<string, AutoDmEvidence>) {
  const dispatchInboxReply = vi.fn(async () => ({ ref: "delivery-1" }));
  const fake = {
    id: "fake" as const,
    readAutoDmEvidence: vi.fn(async (_cred: unknown, q: { activityRef: string }) => evidenceByActivity[q.activityRef] ?? null),
    inboxReplyEligibility: vi.fn(async () => ({ allowed: true, humanAgent: false, media: false })),
    dispatchInboxReply,
    reconcileInboxReply: vi.fn(async () => null),
  } as unknown as SocialProvider & SocialSender & { id: "fake" };
  return { fake, dispatchInboxReply };
}

/**
 * In-memory pool modeling migration 0433:
 * - social_auto_dm_opt_outs keyed by (tenant_id, connection_id, recipient_hash)
 * - per-(tenant_id, connection_id) async mutex modeling pg_advisory_xact_lock(..., 713)
 * - transaction boundary tracking (BEGIN / COMMIT / ROLLBACK)
 */
function makeOptOutPool(jobs: ReturnType<typeof makeJob>[]) {
  const optOuts = new Set<string>();
  const finishes: { id: string; state: string; reason: string | null; recipient: string | null }[] = [];
  const txEvents: string[] = [];
  const locks = new Map<string, Promise<void>>();
  let queue = [...jobs];

  const key = (tenantId: string, connectionId: string, recipientHash: string) =>
    `${tenantId}:${connectionId}:${recipientHash}`;

  const withConnectionLock = async <T>(tenantId: string, connectionId: string, fn: () => Promise<T>): Promise<T> => {
    const lockKey = `${tenantId}:${connectionId}`;
    const prev = locks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => { release = resolve; });
    locks.set(lockKey, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const runQuery = async (sql: string, values: unknown[], inTx: boolean): Promise<{ rows: Record<string, unknown>[] }> => {
    if (sql.includes("social_auto_dm_claim")) {
      const claimed = queue;
      queue = [];
      return { rows: [{ jobs: claimed }] };
    }
    if (sql.includes("social_auto_dm_opt_out(")) {
      const [tenantId, connectionId, recipientHash] = values as [string, string, string];
      txEvents.push(`opt_out:inTx=${inTx}`);
      if (!/^[0-9a-f]{64}$/.test(recipientHash)) {
        throw new Error("invalid auto-dm opt-out");
      }
      const inserted = await withConnectionLock(tenantId, connectionId, async () => {
        const k = key(tenantId, connectionId, recipientHash);
        if (optOuts.has(k)) return false;
        optOuts.add(k);
        return true;
      });
      return { rows: [{ social_auto_dm_opt_out: inserted }] };
    }
    if (sql.includes("social_auto_dm_begin(")) {
      const [tenantId, jobId, , recipientHash] = values as [string, string, string, string];
      const job = jobs.find((j) => j.id === jobId);
      const connectionId = job?.connection_id ?? CONN_A;
      const state = await withConnectionLock(tenantId, connectionId, async () => {
        return optOuts.has(key(tenantId, connectionId, recipientHash)) ? "suppressed" : "dispatch";
      });
      return { rows: [{ state }] };
    }
    if (sql.includes("social_auto_dm_finish(")) {
      const [, jobId, , state, reason, , , recipient] = values as [string, string, string, string, string | null, string | null, number, string | null];
      finishes.push({ id: jobId, state, reason, recipient });
      return { rows: [{ state }] };
    }
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
      txEvents.push(sql);
      return { rows: [] };
    }
    return { rows: [] };
  };

  const pool = {
    query: <R extends Record<string, unknown>>(sql: string, values: unknown[]) => runQuery(sql, values, false) as Promise<{ rows: R[] }>,
    connect: async () => {
      let inTx = false;
      return {
        query: <R extends Record<string, unknown>>(sql: string, values: unknown[]) => {
          if (sql === "BEGIN") inTx = true;
          if (sql === "COMMIT" || sql === "ROLLBACK") inTx = false;
          return runQuery(sql, values, inTx) as Promise<{ rows: R[] }>;
        },
        release: () => {},
      };
    },
    enqueue(nextJobs: ReturnType<typeof makeJob>[]) {
      jobs.push(...nextJobs);
      queue.push(...nextJobs);
    },
    optOuts,
    finishes,
    txEvents,
  };

  return pool;
}

describe("Auto-DM STOP opt-out", () => {
  const baseTime = new Date("2026-12-29T10:00:30.000Z");

  beforeEach(() => {
    useKeyProvider(createTestKeyProvider({ keys: () => ({ "test-1": "11".repeat(32) }), current: "test-1", retired: [] }));
  });
  afterEach(() => {
    useKeyProvider(null);
  });

  it("persists a hashed opt-out inside a transaction on STOP and suppresses the job without sending", async () => {
    const rawHandle = "@alice_raw_handle";
    const expectedHash = hashRecipient(TENANT_A, CONN_A, rawHandle);
    const job = makeJob({ id: "20000000-0000-4000-8000-000000000001", activity_ref: "msg-stop-1" });
    const pool = makeOptOutPool([job]);
    const { fake, dispatchInboxReply } = makeFakeProvider({
      "msg-stop-1": {
        trigger: "dm",
        targetRef: "msg-stop-1",
        conversationRef: "conv-1",
        postRef: null,
        entryKey: null,
        recipientRef: rawHandle,
        firstName: "Alice",
        text: "STOP please",
        at: new Date("2026-12-29T10:00:00.000Z"),
        lastInboundAt: new Date("2026-12-29T10:00:00.000Z"),
        firstInbound: true,
      },
    });

    await runSocialAutoDm(pool, { fake, recipientKey: RECIPIENT_KEY, now: () => baseTime });

    expect(pool.txEvents).toEqual(["BEGIN", "opt_out:inTx=true", "COMMIT"]);
    expect(pool.optOuts.has(`${TENANT_A}:${CONN_A}:${expectedHash}`)).toBe(true);
    for (const entry of pool.optOuts) {
      expect(entry).not.toContain(rawHandle);
    }
    expect(pool.finishes).toEqual([
      { id: job.id, state: "skipped", reason: "suppressed", recipient: expectedHash },
    ]);
    expect(dispatchInboxReply).not.toHaveBeenCalled();
  });

  it("handles repeat STOP idempotently", async () => {
    const rawHandle = "@bob_handle";
    const expectedHash = hashRecipient(TENANT_A, CONN_A, rawHandle);
    const job1 = makeJob({ id: "20000000-0000-4000-8000-000000000011", activity_ref: "msg-stop-a" });
    const job2 = makeJob({ id: "20000000-0000-4000-8000-000000000012", activity_ref: "msg-stop-b" });
    const pool = makeOptOutPool([job1]);
    const evidence: Record<string, AutoDmEvidence> = {
      "msg-stop-a": {
        trigger: "dm", targetRef: "msg-stop-a", conversationRef: "conv-1", postRef: null, entryKey: null,
        recipientRef: rawHandle, firstName: "Bob", text: "stop", at: new Date("2026-12-29T10:00:00.000Z"), lastInboundAt: new Date("2026-12-29T10:00:00.000Z"), firstInbound: true,
      },
      "msg-stop-b": {
        trigger: "dm", targetRef: "msg-stop-b", conversationRef: "conv-1", postRef: null, entryKey: null,
        recipientRef: rawHandle, firstName: "Bob", text: "STOP", at: new Date("2026-12-29T10:00:00.000Z"), lastInboundAt: new Date("2026-12-29T10:00:00.000Z"), firstInbound: false,
      },
    };
    const { fake, dispatchInboxReply } = makeFakeProvider(evidence);

    await runSocialAutoDm(pool, { fake, recipientKey: RECIPIENT_KEY, now: () => baseTime });
    pool.enqueue([job2]);
    await runSocialAutoDm(pool, { fake, recipientKey: RECIPIENT_KEY, now: () => baseTime });

    expect(pool.optOuts.size).toBe(1);
    expect(pool.optOuts.has(`${TENANT_A}:${CONN_A}:${expectedHash}`)).toBe(true);
    expect(pool.finishes).toHaveLength(2);
    expect(pool.finishes.every((f) => f.state === "skipped" && f.reason === "suppressed")).toBe(true);
    expect(dispatchInboxReply).not.toHaveBeenCalled();
  });

  it("isolates opt-outs per (tenant_id, connection_id, recipient_hash)", async () => {
    const rawHandle = "@shared_user";
    const jobStop = makeJob({ id: "20000000-0000-4000-8000-000000000021", tenant_id: TENANT_A, connection_id: CONN_A, activity_ref: "msg-stop" });
    const jobSameScope = makeJob({ id: "20000000-0000-4000-8000-000000000022", tenant_id: TENANT_A, connection_id: CONN_A, activity_ref: "msg-same" });
    const jobOtherConn = makeJob({ id: "20000000-0000-4000-8000-000000000023", tenant_id: TENANT_A, connection_id: CONN_B, activity_ref: "msg-conn-b" });
    const jobOtherTenant = makeJob({ id: "20000000-0000-4000-8000-000000000024", tenant_id: TENANT_B, connection_id: CONN_A, activity_ref: "msg-tenant-b" });

    const baseEv = (targetRef: string, text: string): AutoDmEvidence => ({
      trigger: "dm", targetRef, conversationRef: "conv-1", postRef: null, entryKey: null,
      recipientRef: rawHandle, firstName: "Sam", text, at: new Date("2026-12-29T10:00:00.000Z"), lastInboundAt: new Date("2026-12-29T10:00:00.000Z"), firstInbound: true,
    });
    const pool = makeOptOutPool([jobStop]);
    const { fake, dispatchInboxReply } = makeFakeProvider({
      "msg-stop": baseEv("msg-stop", "stop"),
      "msg-same": baseEv("msg-same", "hello"),
      "msg-conn-b": baseEv("msg-conn-b", "hello"),
      "msg-tenant-b": baseEv("msg-tenant-b", "hello"),
    });

    await runSocialAutoDm(pool, { fake, recipientKey: RECIPIENT_KEY, now: () => baseTime });
    pool.enqueue([jobSameScope, jobOtherConn, jobOtherTenant]);
    await runSocialAutoDm(pool, { fake, recipientKey: RECIPIENT_KEY, now: () => baseTime });

    expect(pool.finishes.find((f) => f.id === jobSameScope.id)).toMatchObject({ state: "skipped", reason: "suppressed" });
    expect(pool.finishes.find((f) => f.id === jobOtherConn.id)).toMatchObject({ state: "sent", reason: null });
    expect(pool.finishes.find((f) => f.id === jobOtherTenant.id)).toMatchObject({ state: "sent", reason: null });
    expect(dispatchInboxReply).toHaveBeenCalledTimes(2);
    expect(hashRecipient(TENANT_A, CONN_A, rawHandle)).not.toBe(hashRecipient(TENANT_A, CONN_B, rawHandle));
    expect(hashRecipient(TENANT_A, CONN_A, rawHandle)).not.toBe(hashRecipient(TENANT_B, CONN_A, rawHandle));
  });

  it("serializes concurrent STOP vs send so a committed STOP always suppresses before dispatch", async () => {
    const rawHandle = "@race_user";
    const stopJob = makeJob({ id: "20000000-0000-4000-8000-000000000031", activity_ref: "msg-race-stop" });
    const sendJob = makeJob({ id: "20000000-0000-4000-8000-000000000032", activity_ref: "msg-race-send" });
    const pool = makeOptOutPool([stopJob, sendJob]);

    const { fake, dispatchInboxReply } = makeFakeProvider({
      "msg-race-stop": {
        trigger: "dm", targetRef: "msg-race-stop", conversationRef: "conv-1", postRef: null, entryKey: null,
        recipientRef: rawHandle, firstName: "Ray", text: "stop", at: new Date("2026-12-29T10:00:00.000Z"), lastInboundAt: new Date("2026-12-29T10:00:00.000Z"), firstInbound: true,
      },
      "msg-race-send": {
        trigger: "dm", targetRef: "msg-race-send", conversationRef: "conv-1", postRef: null, entryKey: null,
        recipientRef: rawHandle, firstName: "Ray", text: "hello", at: new Date("2026-12-29T10:00:00.000Z"), lastInboundAt: new Date("2026-12-29T10:00:00.000Z"), firstInbound: false,
      },
    });

    await runSocialAutoDm(pool, { fake, recipientKey: RECIPIENT_KEY, now: () => baseTime });

    expect(pool.finishes.find((f) => f.id === stopJob.id)).toMatchObject({ state: "skipped", reason: "suppressed" });
    expect(pool.finishes.find((f) => f.id === sendJob.id)).toMatchObject({ state: "skipped", reason: "suppressed" });
    expect(dispatchInboxReply).not.toHaveBeenCalled();
  });
});

describe("migration 0433_auto_dm_opt_out hygiene", () => {
  const root = path.resolve(process.cwd());
  const sql = readFileSync(path.join(root, "drizzle/0433_auto_dm_opt_out.sql"), "utf8");
  const journal = JSON.parse(readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8")) as {
    entries: { idx: number; when: number; tag: string }[];
  };
  const prevSnapshot = JSON.parse(readFileSync(path.join(root, "drizzle/meta/0432_snapshot.json"), "utf8")) as { id: string };
  const snapshot = JSON.parse(readFileSync(path.join(root, "drizzle/meta/0433_snapshot.json"), "utf8")) as {
    prevId: string;
    tables: Record<string, unknown>;
  };

  it("is additive only, enables forced RLS, secures SECURITY DEFINER, and grants no PUBLIC access", () => {
    expect(sql).not.toMatch(/\b(DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM)\b/i);
    expect(sql).not.toMatch(/GRANT\s+.+\s+TO\s+PUBLIC\b/i);
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("SECURITY DEFINER SET search_path = pg_catalog, pg_temp");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.social_auto_dm_opt_out(uuid, uuid, text) FROM PUBLIC, harvest_app;");
    expect(sql).toContain("IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'harvest_worker') THEN");
    expect(sql).toContain("ON CONFLICT (tenant_id, connection_id, recipient_hash) DO NOTHING");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("social_auto_dm_begin");
  });

  it("chains journal and snapshot cleanly from 0432", () => {
    const entry = journal.entries.find((e) => e.idx === 433);
    expect(entry).toEqual({
      idx: 433,
      version: "7",
      when: 1798490831000,
      tag: "0433_auto_dm_opt_out",
      breakpoints: true,
    });
    expect(snapshot.prevId).toBe(prevSnapshot.id);
    expect(snapshot.tables).toHaveProperty("public.social_auto_dm_opt_outs");
  });
});
