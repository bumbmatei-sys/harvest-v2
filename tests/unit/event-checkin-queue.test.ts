import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { backoff, flushQueue, memoryStore, openQueue, pendingConflicts, pickConflict, waitingCheckInDelta, type QueuedAction } from "../../src/lib/event-checkin/queue";
import { signOut } from "../../src/lib/sign-out";
import { retryable, sendCheckIn } from "../../src/lib/event-checkin/client";
import type { CheckInRecord, CheckInRequest, SendOutcome } from "../../src/lib/event-checkin/contract";
import { CHECKIN_DB, clearCheckInsForOtherMinistry, deleteCheckInDevice } from "../../src/lib/event-checkin/idb-store";
import { eventCheckInEnabled } from "../../src/lib/event-checkin/flag";

// Offline check-in queue: sealing, scope, exactly-once replay, conflicts and clearing. Synthetic ids and names only.
const scope = { userId: "staff-1", tenantId: "11111111-1111-4111-8111-111111111111" };
const eventId = "22222222-2222-4222-8222-222222222222";
const record = (over: Partial<CheckInRecord> = {}): CheckInRecord => ({ userId: "member-1", name: "Andrew Example", rsvp: "going", checkedIn: false, checkedInAt: null, method: null, version: 0, ...over });
let counter = 0;
const action = (over: Partial<QueuedAction> = {}): QueuedAction => ({
  clientActionId: `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`, eventId, action: "check_in", target: { userId: "member-1" }, baseVersion: 0,
  occurredAt: "2026-12-09T10:00:00.000Z", name: "Andrew Example", state: "waiting", attempts: 0, queuedAt: counter, ...over,
});

/** A server that applies each client id once and answers a repeat with the first result. */
function fakeServer() {
  const seen = new Map<string, CheckInRecord>(); let current = record(); let applied = 0;
  const handle = (entry: QueuedAction): SendOutcome => {
    const known = seen.get(entry.clientActionId);
    if (known) return { kind: "replayed", record: known };
    if (entry.baseVersion !== current.version) return { kind: "conflict", current, attempted: { action: entry.action, occurredAt: entry.occurredAt } };
    current = { ...current, checkedIn: entry.action === "check_in", version: current.version + 1, method: "tap", checkedInAt: entry.action === "check_in" ? entry.occurredAt : null };
    applied += 1; seen.set(entry.clientActionId, current);
    return { kind: "applied", record: current };
  };
  return { handle, get applied() { return applied; }, set current(value: CheckInRecord) { current = value; }, get current() { return current; } };
}

describe("sealed queue", () => {
  it("stores only ciphertext under a non-extractable AES-GCM key and reads it back", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope);
    const entry = action({ target: { passToken: "pass-token-synthetic" } });
    await queue.put(entry);
    const [row] = await store.rows();
    const raw = new TextDecoder().decode(new Uint8Array(row.data));
    expect(raw).not.toContain("Andrew");
    expect(raw).not.toContain("pass-token-synthetic");
    expect(row.iv.byteLength).toBe(12);
    const key = await store.getKey();
    expect(key?.extractable).toBe(false);
    expect(key?.algorithm.name).toBe("AES-GCM");
    await expect(crypto.subtle.exportKey("raw", key!)).rejects.toThrow();
    expect(await queue.list(eventId)).toEqual([entry]);
  });

  it("drops a row that was changed or moved to another id", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope);
    const a = action(), b = action();
    await queue.put(a); await queue.put(b);
    const rows = await store.rows();
    const bytes = new Uint8Array(rows[0].data.slice(0)); bytes[0] ^= 1;
    await store.putRow({ ...rows[0], data: bytes.buffer });
    await store.putRow({ ...rows[1], id: "moved" });
    expect(await queue.list()).toEqual([b]);
    expect(store.size()).toBe(1);
  });

  it("wipes everything when another person or ministry opens the device store", async () => {
    const store = memoryStore();
    await (await openQueue(store, scope)).put(action());
    const firstKey = await store.getKey();
    const other = await openQueue(store, { ...scope, tenantId: "33333333-3333-4333-8333-333333333333" });
    expect(await other.list()).toEqual([]);
    expect(await store.getKey()).not.toBe(firstKey);
    await other.put(action());
    expect(await (await openQueue(store, { ...scope, userId: "staff-2", tenantId: other.scope.tenantId })).list()).toEqual([]);
  });

  it("clear() (sign-out) removes rows, key and scope", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope);
    await queue.put(action());
    await queue.clear();
    expect(store.size()).toBe(0);
    expect(await store.getKey()).toBeNull();
    expect(await store.getScope()).toBeNull();
  });
});

describe("flushQueue", () => {
  it("sends each action exactly once, in order, even when the first answer was lost", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope), server = fakeServer();
    const first = action(), second = action({ action: "undo", baseVersion: 1 });
    await queue.put(second); await queue.put(first);
    let lose = true;
    const send = vi.fn(async (entry: QueuedAction): Promise<SendOutcome> => {
      const outcome = server.handle(entry);
      if (lose) { lose = false; return { kind: "offline" }; } // applied on the server, answer lost on the way back
      return outcome;
    });
    const one = await flushQueue(queue, eventId, send);
    expect(one).toMatchObject({ retryLater: true, sent: [] });
    expect((await queue.list())[0]).toMatchObject({ clientActionId: first.clientActionId, attempts: 1 });
    const two = await flushQueue(queue, eventId, send);
    expect(two.retryLater).toBe(false);
    expect(two.sent.map((item) => item.entry.clientActionId)).toEqual([first.clientActionId, second.clientActionId]);
    expect(server.applied).toBe(2);
    expect(send.mock.calls.map(([entry]) => entry.clientActionId)).toEqual([first.clientActionId, first.clientActionId, second.clientActionId]);
    expect(await queue.list()).toEqual([]);
    // A third flush sends nothing.
    expect((await flushQueue(queue, eventId, send)).sent).toEqual([]);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("keeps a conflict with both versions for the person's choice, and settles one that already matches", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope), server = fakeServer();
    server.current = record({ checkedIn: false, version: 2 });
    const undo = action({ action: "undo", baseVersion: 1, target: { userId: "member-1" } });
    await queue.put(undo);
    const result = await flushQueue(queue, eventId, async (entry) => server.handle(entry));
    expect(result.conflicts).toEqual([]);
    expect(result.sent[0].record.version).toBe(2);
    expect(await queue.list()).toEqual([]);

    const checkIn = action({ baseVersion: 1 });
    await queue.put(checkIn);
    const conflicted = await flushQueue(queue, eventId, async (entry) => server.handle(entry));
    expect(conflicted.conflicts).toHaveLength(1);
    const [stored] = await queue.list();
    expect(stored).toMatchObject({ clientActionId: checkIn.clientActionId, state: "conflict", current: { version: 2, checkedIn: false } });
    expect(server.applied).toBe(0);
    // A stored conflict is not sent again until a choice is made.
    const again = vi.fn(async (entry: QueuedAction) => server.handle(entry));
    await flushQueue(queue, eventId, again);
    expect(again).not.toHaveBeenCalled();
  });

  it("keeps refusals with their reason and only flushes the asked event", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope);
    const other = action({ eventId: "44444444-4444-4444-8444-444444444444" }), mine = action({ target: { passToken: "expired" } }), forbidden = action();
    await queue.put(other); await queue.put(mine); await queue.put(forbidden);
    const result = await flushQueue(queue, eventId, async (entry) => ("passToken" in entry.target ? { kind: "rejected", error: "pass_expired" } : { kind: "failed", status: 403 }));
    expect(result.rejected.map((entry) => entry.error)).toEqual(["pass_expired", "refused"]);
    expect((await queue.list(other.eventId))[0].state).toBe("waiting");
  });

  it("with two stored conflicts, Choose shows the chosen one, otherwise the first", async () => {
    const store = memoryStore(), queue = await openQueue(store, scope), server = fakeServer();
    server.current = record({ checkedIn: false, version: 4 });
    const first = action({ baseVersion: 1, name: "Andrew Example" }), second = action({ baseVersion: 2, name: "Rebecca Example", target: { userId: "member-2" } });
    await queue.put(first); await queue.put(second);
    const result = await flushQueue(queue, eventId, async (entry) => server.handle(entry));
    expect(result.conflicts).toHaveLength(2);
    const conflicts = pendingConflicts([], await queue.list(eventId));
    expect(conflicts.map((item) => item.stored)).toEqual([true, true]);
    expect(pickConflict(conflicts, null)?.entry.clientActionId).toBe(first.clientActionId);
    expect(pickConflict(conflicts, second.clientActionId)?.entry.clientActionId).toBe(second.clientActionId);
    expect(pickConflict(conflicts, "gone")?.entry.clientActionId).toBe(first.clientActionId);
    // One taken online (in memory) comes before the stored ones.
    const online = { entry: action({ name: "Samuel Example" }), current: record({ version: 9 }), stored: false };
    expect(pickConflict(pendingConflicts([online], await queue.list(eventId)), null)).toBe(online);
    expect(pickConflict([], null)).toBeNull();
  });

  it("backs off from 2 s up to a minute", () => {
    expect(backoff(0, () => 0)).toBe(2000);
    expect(backoff(1, () => 0)).toBe(4000);
    expect(backoff(9, () => 0)).toBe(60_000);
    expect(backoff(3, () => 1)).toBe(20_000);
  });
});

describe("sendCheckIn", () => {
  const body: CheckInRequest = { clientActionId: "00000000-0000-4000-8000-000000000999", action: "check_in", userId: "member-1", baseVersion: 0, occurredAt: "2026-12-09T10:00:00.000Z" };
  const reply = (status: number, data: unknown) => vi.fn(async () => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } }));
  it("maps the contract's answers", async () => {
    const run = reply(200, { status: "replayed", record: record({ checkedIn: true, version: 1 }) });
    expect(await sendCheckIn(scope.tenantId, eventId, body, run)).toMatchObject({ kind: "replayed", record: { version: 1 } });
    const [url, init] = run.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/workspaces/${scope.tenantId}/events/${eventId}/check-ins`);
    expect(JSON.parse(String(init.body))).toEqual(body);
    expect(await sendCheckIn(scope.tenantId, eventId, body, reply(409, { status: "conflict", current: record({ version: 3 }), attempted: { action: "check_in", occurredAt: body.occurredAt } })))
      .toMatchObject({ kind: "conflict", current: { version: 3 } });
    expect(await sendCheckIn(scope.tenantId, eventId, body, reply(422, { error: "event_not_open" }))).toEqual({ kind: "rejected", error: "event_not_open" });
    expect(await sendCheckIn(scope.tenantId, eventId, body, reply(200, { status: "applied" }))).toEqual({ kind: "failed", status: 502 });
    expect(await sendCheckIn(scope.tenantId, eventId, body, vi.fn(async () => { throw new TypeError("network"); }))).toEqual({ kind: "offline" });
    const server = await sendCheckIn(scope.tenantId, eventId, body, reply(503, {}));
    expect(server).toEqual({ kind: "failed", status: 503 });
    expect(retryable(server)).toBe(true);
    expect(retryable({ kind: "failed", status: 404 })).toBe(false);
  });
});

describe("device clearing", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("deletes the store on sign-out and never throws without IndexedDB", async () => {
    await expect(deleteCheckInDevice()).resolves.toBeUndefined();
    const deleted: string[] = [];
    vi.stubGlobal("indexedDB", { deleteDatabase: (name: string) => { deleted.push(name); const request: Record<string, unknown> = {}; queueMicrotask(() => (request.onsuccess as () => void)()); return request; } });
    await deleteCheckInDevice();
    expect(deleted).toEqual([CHECKIN_DB]);
  });
  it("deletes a store held for another ministry, and keeps one for this ministry", async () => {
    vi.stubGlobal("indexedDB", { databases: async () => [{ name: CHECKIN_DB }] });
    const remove = vi.fn(async () => undefined);
    await clearCheckInsForOtherMinistry(scope.tenantId, async () => ({ ...scope, tenantId: "33333333-3333-4333-8333-333333333333" }), remove);
    expect(remove).toHaveBeenCalledTimes(1);
    await clearCheckInsForOtherMinistry(scope.tenantId, async () => scope, remove);
    expect(remove).toHaveBeenCalledTimes(1);
  });
  it("a successful sign-out deletes the device store after the session ends", async () => {
    const order: string[] = [];
    vi.stubGlobal("indexedDB", { deleteDatabase: (name: string) => { order.push(`delete ${name}`); const request: Record<string, unknown> = {}; queueMicrotask(() => (request.onsuccess as () => void)()); return request; } });
    const result = await signOut(async () => { order.push("sign out"); return { data: { success: true }, error: null } as never; }, { count: async () => 0, ask: null });
    expect(order).toEqual(["sign out", `delete ${CHECKIN_DB}`]);
    expect(result).toMatchObject({ error: null });
  });
  it("a successful sign-out also forgets what the tab remembered (filters, scroll, the person); a failed one keeps it", async () => {
    vi.stubGlobal("indexedDB", { deleteDatabase: () => { const request: Record<string, unknown> = {}; queueMicrotask(() => (request.onsuccess as () => void)()); return request; } });
    const data = new Map([["hv:scroll", "[]"], ["hv:view:ledger:t", "{}"], ["hv:user", "u1"], ["other", "keep"]]);
    vi.stubGlobal("window", { sessionStorage: { get length() { return data.size; }, key: (i: number) => [...data.keys()][i] ?? null, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } });
    const options = { count: async () => 0, ask: null };
    await signOut(async () => ({ data: null, error: { status: 500 } }) as never, options);
    expect(data.size).toBe(4);
    await signOut(async () => ({ data: { success: true }, error: null }) as never, options);
    expect([...data.keys()]).toEqual(["other"]);
  });
  it("a failed sign-out leaves the store (the person is still signed in) unless the screen forces it", async () => {
    const deleted: string[] = [];
    vi.stubGlobal("indexedDB", { deleteDatabase: (name: string) => { deleted.push(name); const request: Record<string, unknown> = {}; queueMicrotask(() => (request.onsuccess as () => void)()); return request; } });
    const options = { count: async () => 1, ask: async () => true };
    const failed = async () => ({ data: null, error: { status: 500, message: "server" } }) as never;
    expect(await signOut(failed, options)).toMatchObject({ error: { status: 500 } });
    await expect(signOut(async () => { throw new TypeError("offline"); }, options)).rejects.toThrow("offline");
    expect(deleted).toEqual([]);
    await signOut(failed, { ...options, force: true });
    await expect(signOut(async () => { throw new TypeError("offline"); }, { ...options, force: true })).rejects.toThrow("offline");
    expect(deleted).toEqual([CHECKIN_DB, CHECKIN_DB]);
  });
  it("asks first while check-ins are waiting: Cancel keeps everything, Sign out deletes and signs out; no question when none wait", async () => {
    const deleted: string[] = [];
    vi.stubGlobal("indexedDB", { deleteDatabase: (name: string) => { deleted.push(name); const request: Record<string, unknown> = {}; queueMicrotask(() => (request.onsuccess as () => void)()); return request; } });
    const end = vi.fn(async () => ({ data: { success: true }, error: null }) as never);
    const ask = vi.fn(async () => false);
    expect(await signOut(end, { count: async () => 3, ask })).toBeNull();
    expect(ask).toHaveBeenCalledWith(3);
    expect(end).not.toHaveBeenCalled();
    expect(deleted).toEqual([]);
    ask.mockResolvedValueOnce(true);
    expect(await signOut(end, { count: async () => 3, ask })).toMatchObject({ error: null });
    expect(end).toHaveBeenCalledTimes(1);
    expect(deleted).toEqual([CHECKIN_DB]);
    ask.mockClear();
    await signOut(end, { count: async () => 0, ask });
    expect(ask).not.toHaveBeenCalled();
    expect(end).toHaveBeenCalledTimes(2);
  });
  it("no screen signs out without the shared helper (phone menu, Connect, account deletion, staff reviews, app shell)", () => {
    const callers = ["src/components/app-shell.tsx", "src/components/phone-nav/free-account-menu.tsx", "src/components/connect/personal-sign-out.tsx", "src/components/connect/claim-form.tsx",
      "src/components/delete-account-form.tsx", "src/components/platform/second-check-screen.tsx"];
    for (const file of callers) {
      const source = readFileSync(file, "utf8");
      expect(source, file).toContain('from "@/lib/sign-out"');
      expect(source, file).not.toContain("authClient.signOut");
    }
    const search = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((item) =>
      item.isDirectory() ? search(`${dir}/${item.name}`) : /\.tsx?$/.test(item.name) ? [`${dir}/${item.name}`] : []);
    expect(search("src").filter((file) => file !== "src/lib/sign-out.ts" && readFileSync(file, "utf8").includes("authClient.signOut"))).toEqual([]);
  });
  it("does nothing on a ministry switch when the device holds no store", async () => {
    const open = vi.fn();
    vi.stubGlobal("indexedDB", { databases: async () => [{ name: "other" }], open, deleteDatabase: open });
    await clearCheckInsForOtherMinistry(scope.tenantId);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("flag", () => {
  it("is off unless HARVEST_EVENT_CHECKINS=1 (the server's own switch)", () => {
    expect(eventCheckInEnabled({})).toBe(false);
    expect(eventCheckInEnabled({ HARVEST_EVENT_CHECKINS: "enabled" })).toBe(false);
    expect(eventCheckInEnabled({ HARVEST_EVENT_CHECKINS: "1" })).toBe(true);
  });
});

describe("waitingCheckInDelta", () => {
  it("collapses offline check_in then undo for the same userId to 0", () => {
    const records = [record({ userId: "u1", checkedIn: false })];
    const entries = [
      action({ target: { userId: "u1" }, action: "check_in", state: "waiting", queuedAt: 1 }),
      action({ target: { userId: "u1" }, action: "undo", state: "waiting", queuedAt: 2 }),
    ];
    expect(waitingCheckInDelta(entries, records)).toBe(0);
  });
  it("collapses offline undo then check_in for an already checked-in user to 0 and for an unchecked user to +1", () => {
    const records = [record({ userId: "u1", checkedIn: true }), record({ userId: "u2", checkedIn: false })];
    const entries = [
      action({ target: { userId: "u1" }, action: "undo", state: "waiting", queuedAt: 1 }),
      action({ target: { userId: "u1" }, action: "check_in", state: "waiting", queuedAt: 2 }),
      action({ target: { userId: "u2" }, action: "undo", state: "waiting", queuedAt: 3 }),
      action({ target: { userId: "u2" }, action: "check_in", state: "waiting", queuedAt: 4 }),
    ];
    expect(waitingCheckInDelta(entries, records)).toBe(1);
  });
  it("counts offline undo for an already checked-in user as -1 and ignores non-waiting entries", () => {
    const records = [record({ userId: "u1", checkedIn: true }), record({ userId: "u2", checkedIn: false })];
    const entries = [
      action({ target: { userId: "u1" }, action: "undo", state: "waiting", queuedAt: 1 }),
      action({ target: { userId: "u2" }, action: "check_in", state: "conflict", queuedAt: 2 }),
      action({ target: { userId: "u2" }, action: "check_in", state: "rejected", queuedAt: 3 }),
    ];
    expect(waitingCheckInDelta(entries, records)).toBe(-1);
  });
  it("dedupes repeated QR passToken waiting scans and collapses check_in then undo on the same pass", () => {
    const entries = [
      action({ target: { passToken: "pass-1" }, action: "check_in", state: "waiting", queuedAt: 1 }),
      action({ target: { passToken: "pass-1" }, action: "check_in", state: "waiting", queuedAt: 2 }),
      action({ target: { passToken: "pass-2" }, action: "check_in", state: "waiting", queuedAt: 3 }),
      action({ target: { passToken: "pass-2" }, action: "undo", state: "waiting", queuedAt: 4 }),
    ];
    expect(waitingCheckInDelta(entries, [])).toBe(1);
  });
});

