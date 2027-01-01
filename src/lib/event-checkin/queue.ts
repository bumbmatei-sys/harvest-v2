import { matchesAction, type CheckInAction, type CheckInRecord, type CheckInRejection, type SendOutcome } from "./contract";
import { retryable } from "./client";

/**
 * Offline check-ins (founder decision, 9 Dec 2026): only check-in actions taken while offline are kept on the device, nothing else.
 * Each action is sealed with AES-GCM under a non-extractable key created here and kept beside the rows (the key can be used by this
 * origin but never read out). Rows are bound to the signed-in person and the ministry; a different person or ministry clears them,
 * and sign-out and a ministry switch delete the whole store. No roster, list or response is ever written here.
 */
export type QueuedTarget = { userId: string } | { passToken: string };
export type QueuedAction = {
  clientActionId: string; eventId: string; action: CheckInAction; target: QueuedTarget; baseVersion: number; occurredAt: string;
  /** Shown in the waiting list; the name the screen already had in memory when the action was taken (empty for a scanned pass). */
  name: string;
  state: "waiting" | "conflict" | "rejected";
  current?: CheckInRecord; error?: CheckInRejection | "refused"; attempts: number; queuedAt: number;
};
export type SealedRow = { id: string; iv: Uint8Array; data: ArrayBuffer };
export type QueueScope = { userId: string; tenantId: string };

/** Storage behind the queue: IndexedDB in the browser, a Map in unit tests. */
export interface QueueStore {
  getKey(): Promise<CryptoKey | null>; putKey(key: CryptoKey): Promise<void>;
  getScope(): Promise<QueueScope | null>; putScope(scope: QueueScope): Promise<void>;
  rows(): Promise<SealedRow[]>; putRow(row: SealedRow): Promise<void>; deleteRow(id: string): Promise<void>;
  /** Removes every row, the key and the scope. */
  wipe(): Promise<void>;
}

const encoder = new TextEncoder(), decoder = new TextDecoder();
const associated = (scope: QueueScope, id: string) => encoder.encode(`harvest-checkin:v1:${scope.userId}:${scope.tenantId}:${id}`);

export type CheckInQueue = Awaited<ReturnType<typeof openQueue>>;

/** Opens the queue for one person in one ministry; anything stored for someone or somewhere else is wiped first. */
export async function openQueue(store: QueueStore, scope: QueueScope, subtle: SubtleCrypto = crypto.subtle) {
  const stored = await store.getScope();
  if (stored && (stored.userId !== scope.userId || stored.tenantId !== scope.tenantId)) await store.wipe();
  let key = await store.getKey();
  if (!key) { key = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); await store.putKey(key); }
  await store.putScope(scope);
  const sealKey = key;

  async function seal(entry: QueuedAction): Promise<SealedRow> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: associated(scope, entry.clientActionId) }, sealKey, encoder.encode(JSON.stringify(entry)));
    return { id: entry.clientActionId, iv, data };
  }
  async function open(row: SealedRow): Promise<QueuedAction | null> {
    try {
      const plain = await subtle.decrypt({ name: "AES-GCM", iv: row.iv as Uint8Array<ArrayBuffer>, additionalData: associated(scope, row.id) }, sealKey, row.data);
      const entry = JSON.parse(decoder.decode(plain)) as QueuedAction;
      return entry.clientActionId === row.id ? entry : null;
    } catch { return null; }
  }

  return {
    scope,
    /** Every stored action (oldest first), optionally for one event. A row that does not open (changed or from an old key) is dropped. */
    async list(eventId?: string) {
      const entries: QueuedAction[] = [];
      for (const row of await store.rows()) {
        const entry = await open(row);
        if (!entry) { await store.deleteRow(row.id); continue; }
        if (!eventId || entry.eventId === eventId) entries.push(entry);
      }
      return entries.sort((a, b) => a.queuedAt - b.queuedAt);
    },
    async put(entry: QueuedAction) { await store.putRow(await seal(entry)); },
    async remove(id: string) { await store.deleteRow(id); },
    async clear() { await store.wipe(); },
  };
}

/** A check-in that met a newer version on the server and waits for the person's choice: in memory (taken online) or stored (sent from the queue). */
export type PendingConflict = { entry: QueuedAction; current: CheckInRecord; stored: boolean };

/** Every conflict waiting for a choice: those taken online first, then the stored ones in the order they were taken. */
export function pendingConflicts(memory: readonly PendingConflict[], entries: readonly QueuedAction[]): PendingConflict[] {
  return [...memory, ...entries.filter((entry) => entry.state === "conflict" && entry.current).map((entry) => ({ entry, current: entry.current!, stored: true }))];
}

/** The conflict the dialog shows: the one the person chose (Choose on its row), otherwise the first. */
export function pickConflict(conflicts: readonly PendingConflict[], chosen: string | null) {
  return conflicts.find((item) => item.entry.clientActionId === chosen) ?? conflicts[0] ?? null;
}

export type FlushResult = { sent: { entry: QueuedAction; record: CheckInRecord }[]; conflicts: QueuedAction[]; rejected: QueuedAction[]; retryLater: boolean };

/**
 * Sends the waiting actions of one event in the order they were taken, each with its own id (so a repeat is answered "replayed", never applied twice).
 * Stops at the first send that did not reach the server and reports retryLater; conflicts and refusals stay stored until the person decides.
 * A conflict whose current record already shows what the action asked for (someone else checked the same person in) is settled without asking.
 */
export async function flushQueue(queue: CheckInQueue, eventId: string, send: (entry: QueuedAction) => Promise<SendOutcome>): Promise<FlushResult> {
  const result: FlushResult = { sent: [], conflicts: [], rejected: [], retryLater: false };
  for (const entry of await queue.list(eventId)) {
    if (entry.state !== "waiting") continue;
    const outcome = await send(entry);
    if (outcome.kind === "applied" || outcome.kind === "replayed") { await queue.remove(entry.clientActionId); result.sent.push({ entry, record: outcome.record }); continue; }
    if (outcome.kind === "conflict") {
      if (matchesAction(outcome.current, entry.action)) { await queue.remove(entry.clientActionId); result.sent.push({ entry, record: outcome.current }); continue; }
      const next = { ...entry, state: "conflict" as const, current: outcome.current };
      await queue.put(next); result.conflicts.push(next); continue;
    }
    if (outcome.kind === "rejected") { const next = { ...entry, state: "rejected" as const, error: outcome.error }; await queue.put(next); result.rejected.push(next); continue; }
    if (retryable(outcome)) { await queue.put({ ...entry, attempts: entry.attempts + 1 }); result.retryLater = true; break; }
    const next = { ...entry, state: "rejected" as const, error: "refused" as const };
    await queue.put(next); result.rejected.push(next);
  }
  return result;
}

/** Waiting time before the next automatic try: 2 s doubling to at most a minute, with up to a quarter added at random. */
export function backoff(attempt: number, random: () => number = Math.random) {
  const base = Math.min(60_000, 2_000 * 2 ** Math.max(0, Math.min(attempt, 10)));
  return Math.round(base + base * 0.25 * random());
}

/** The device time of a tap, sent as occurredAt; the server clamps it. */
export const deviceTime = (now = Date.now()) => new Date(now).toISOString();

/** A test and fallback store kept in memory only. */
export function memoryStore(): QueueStore & { size(): number } {
  let key: CryptoKey | null = null, scope: QueueScope | null = null;
  const rows = new Map<string, SealedRow>();
  return {
    async getKey() { return key; }, async putKey(value) { key = value; },
    async getScope() { return scope; }, async putScope(value) { scope = value; },
    async rows() { return [...rows.values()]; }, async putRow(row) { rows.set(row.id, row); }, async deleteRow(id) { rows.delete(id); },
    async wipe() { key = null; scope = null; rows.clear(); },
    size: () => rows.size,
  };
}

/**
 * Computes the optimistic checked-in count delta from queued actions still waiting to send.
 * Multiple waiting actions for the same person collapse to their latest action, and duplicate
 * waiting QR scans for the same pass token are counted only once.
 */
export function waitingCheckInDelta(
  entries: readonly QueuedAction[],
  records: readonly { userId: string; checkedIn: boolean }[],
): number {
  const latestByUser = new Map<string, QueuedAction>();
  const latestByPass = new Map<string, QueuedAction>();
  for (const entry of entries) {
    if (entry.state !== "waiting") continue;
    if ("userId" in entry.target) latestByUser.set(entry.target.userId, entry);
    else latestByPass.set(entry.target.passToken, entry);
  }
  let delta = 0;
  for (const [userId, entry] of latestByUser) {
    const record = records.find((item) => item.userId === userId);
    if (record) delta += entry.action === "check_in" ? (record.checkedIn ? 0 : 1) : (record.checkedIn ? -1 : 0);
  }
  for (const entry of latestByPass.values()) {
    delta += entry.action === "check_in" ? 1 : 0;
  }
  return delta;
}

