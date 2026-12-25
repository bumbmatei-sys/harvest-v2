"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";
import { listCheckIns, retryable, sendCheckIn, sendGoing } from "@/lib/event-checkin/client";
import { matchesAction, type CheckInAction, type CheckInRecord, type CheckInRejection, type CheckInRequest, type SendOutcome } from "@/lib/event-checkin/contract";
import { backoff, deviceTime, flushQueue, memoryStore, openQueue, pendingConflicts, pickConflict, type CheckInQueue, type PendingConflict, type QueuedAction } from "@/lib/event-checkin/queue";
import { idbStore } from "@/lib/event-checkin/idb-store";

export type RowBadge = "waiting" | "sent" | "conflict" | "rejected";
export type { PendingConflict };
export type ActResult = { kind: "done"; record: CheckInRecord } | { kind: "queued" } | { kind: "conflict" } | { kind: "rejected"; error: CheckInRejection | "refused" };
type Counts = { checkedIn: number; going: number };
type Load = "loading" | "ready" | "offline" | "error";

const body = (entry: QueuedAction): CheckInRequest => ({ clientActionId: entry.clientActionId, action: entry.action, baseVersion: entry.baseVersion, occurredAt: entry.occurredAt,
  ...("userId" in entry.target ? { userId: entry.target.userId } : { passToken: entry.target.passToken }) });
const targetUser = (entry: QueuedAction) => ("userId" in entry.target ? entry.target.userId : null);
const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;
function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback); window.addEventListener("offline", callback);
  return () => { window.removeEventListener("online", callback); window.removeEventListener("offline", callback); };
}

/**
 * State of the check-in screen. The list and counts live in memory only (they are never written to the device). A tap is sent at once when
 * online; an action that cannot reach the server is sealed into the device queue and sent by itself when the connection returns (the
 * online event, then retries with backoff), each exactly once through its client id. Conflicts wait for the person's choice.
 */
export function useCheckIn({ tenantId, eventId, userId }: { tenantId: string; eventId: string; userId: string }) {
  const t = useTranslations("CheckIn");
  const [records, setRecords] = useState<CheckInRecord[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [open, setOpen] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [load, setLoad] = useState<Load>("loading");
  const loadRef = useRef<Load>("loading");
  useEffect(() => { loadRef.current = load; }, [load]);
  const online = useSyncExternalStore(subscribeOnline, isOnline, () => true);
  const [entries, setEntries] = useState<QueuedAction[]>([]);
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const [memoryConflicts, setMemoryConflicts] = useState<PendingConflict[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, CheckInRejection | "refused">>({});
  const queueRef = useRef<Promise<CheckInQueue> | null>(null);
  const flushing = useRef(false), attempt = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null), queryRef = useRef(""), fetched = useRef<string | null>(null);

  const queue = useCallback(() => (queueRef.current ??= openQueue(idbStore(), { userId, tenantId }).catch(() => openQueue(memoryStore(), { userId, tenantId }))), [tenantId, userId]);
  // After sign-out the device store is gone: reads then show nothing rather than failing.
  const refreshEntries = useCallback(async () => { setEntries(await (await queue()).list(eventId).catch(() => [])); }, [eventId, queue]);

  /** Server truth for one person; counts move only when the checked-in state changes. (No state update runs inside another's updater: React may call updaters twice.) */
  const recordsRef = useRef<CheckInRecord[]>([]);
  useEffect(() => { recordsRef.current = records; }, [records]);
  const applyRecord = useCallback((record: CheckInRecord) => {
    const before = recordsRef.current.find((item) => item.userId === record.userId) ?? null;
    if (before && before.version > record.version) return;
    const delta = (record.checkedIn ? 1 : 0) - (before?.checkedIn ? 1 : 0);
    const place = (list: CheckInRecord[]) => (list.some((item) => item.userId === record.userId) ? list.map((item) => (item.userId === record.userId ? record : item)) : [record, ...list]);
    recordsRef.current = place(recordsRef.current);
    if (delta) setCounts((value) => value && { ...value, checkedIn: Math.max(0, value.checkedIn + delta) });
    setRecords(place);
  }, []);

  const fetchPage = useCallback(async (after: string | null, q: string) => {
    fetched.current = q;
    const result = await listCheckIns(tenantId, eventId, { after, q });
    if (q !== queryRef.current) return;
    if (!result.ok) { setLoad((value) => (value === "ready" ? value : result.status === 0 ? "offline" : "error")); return; }
    setRecords((list) => (after ? [...list, ...result.data.items.filter((item) => !list.some((known) => known.userId === item.userId))] : result.data.items));
    setCounts(result.data.counts); setOpen(result.data.open !== false); setCursor(result.data.nextCursor); setLoad("ready");
  }, [eventId, tenantId]);

  /** A periodic read keeps counts live and updates the people already shown, without resetting paging. */
  const refreshLive = useCallback(async () => {
    const result = await listCheckIns(tenantId, eventId, { q: queryRef.current });
    if (!result.ok) return;
    setCounts(result.data.counts); setOpen(result.data.open !== false);
    setRecords((list) => list.map((item) => { const fresh = result.data.items.find((next) => next.userId === item.userId); return fresh && fresh.version >= item.version ? fresh : item; }));
  }, [eventId, tenantId]);

  const store = useCallback(async (entry: QueuedAction) => { await (await queue()).put(entry); await refreshEntries(); }, [queue, refreshEntries]);

  const markSent = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setSent((value) => new Set([...value, ...ids]));
    setTimeout(() => setSent((value) => { const next = new Set(value); ids.forEach((id) => next.delete(id)); return next; }), 6000);
  }, []);

  const flush = useCallback(async () => {
    if (flushing.current || !isOnline()) return;
    flushing.current = true;
    try {
      const q = await queue();
      const result = await flushQueue(q, eventId, (entry) => sendCheckIn(tenantId, eventId, body(entry))).catch(() => null);
      if (!result) return; // the device store was deleted (signed out)
      result.sent.forEach(({ record }) => applyRecord(record));
      markSent(result.sent.map(({ record }) => record.userId));
      if (result.sent.length) notify.success(t("sentToast", { count: result.sent.length }), { id: `checkin-sent-${eventId}` });
      if (result.retryLater) { attempt.current += 1; if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), backoff(attempt.current)); }
      else attempt.current = 0;
      await refreshEntries();
    } finally { flushing.current = false; }
  }, [applyRecord, eventId, markSent, queue, refreshEntries, t, tenantId]);

  const handle = useCallback((first: QueuedAction, firstOutcome: SendOutcome): Promise<ActResult> => {
    const settle = async (entry: QueuedAction, outcome: SendOutcome, rebased: boolean): Promise<ActResult> => {
    const user = targetUser(entry);
    if (outcome.kind === "applied" || outcome.kind === "replayed") { applyRecord(outcome.record); return { kind: "done", record: outcome.record }; }
    if (outcome.kind === "conflict") {
      if (matchesAction(outcome.current, entry.action)) { applyRecord(outcome.current); return { kind: "done", record: outcome.current }; }
      // A scanned pass carries no known version: one fresh try on the current version is the staff member's intent, not a lost edit.
      if (!user && !rebased) {
        const retry = { ...entry, clientActionId: crypto.randomUUID(), baseVersion: outcome.current.version };
        return settle(retry, await sendCheckIn(tenantId, eventId, body(retry)), true);
      }
      setMemoryConflicts((list) => [...list, { entry, current: outcome.current, stored: false }]);
      return { kind: "conflict" };
    }
    if (outcome.kind === "rejected") { if (user) setRowErrors((value) => ({ ...value, [user]: outcome.error })); return { kind: "rejected", error: outcome.error }; }
    if (retryable(outcome)) {
      await store({ ...entry, attempts: entry.attempts + 1 });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), backoff(attempt.current));
      return { kind: "queued" };
    }
    if (user) setRowErrors((value) => ({ ...value, [user]: "refused" }));
    return { kind: "rejected", error: "refused" };
    };
    return settle(first, firstOutcome, false);
  }, [applyRecord, eventId, flush, store, tenantId]);

  const send = useCallback(async (entry: QueuedAction): Promise<ActResult> => {
    const user = targetUser(entry);
    if (!isOnline()) { await store(entry); return { kind: "queued" }; }
    if (user) setSending((value) => new Set(value).add(user));
    try { return await handle(entry, await sendCheckIn(tenantId, eventId, body(entry))); }
    finally { if (user) setSending((value) => { const next = new Set(value); next.delete(user); return next; }); }
  }, [eventId, handle, store, tenantId]);

  /** One tap on a person, or one scanned pass. */
  const act = useCallback(async (target: { record: CheckInRecord } | { passToken: string }, action: CheckInAction) => {
    const record = "record" in target ? target.record : null;
    if (record) setRowErrors((value) => { const next = { ...value }; delete next[record.userId]; return next; });
    return send({ clientActionId: crypto.randomUUID(), eventId, action, target: record ? { userId: record.userId } : { passToken: (target as { passToken: string }).passToken },
      baseVersion: record?.version ?? 0, occurredAt: deviceTime(), name: record?.name ?? "", state: "waiting", attempts: 0, queuedAt: Date.now() });
  }, [eventId, send]);

  /** "Mark as going" needs the server: the list and the count are read again from it. */
  const going = useCallback(async (record: CheckInRecord) => {
    setSending((value) => new Set(value).add(record.userId));
    const fresh = await sendGoing(tenantId, eventId, record.userId);
    setSending((value) => { const next = new Set(value); next.delete(record.userId); return next; });
    // Refused (the window may have just closed): read again, so the button goes when it should.
    if (!fresh) { notify.error(t("markGoingFailed")); await refreshLive(); return; }
    applyRecord(fresh);
    await refreshLive();
  }, [applyRecord, eventId, refreshLive, t, tenantId]);

  const [chosen, setChosen] = useState<string | null>(null);
  const conflict = useMemo(() => pickConflict(pendingConflicts(memoryConflicts, entries), chosen), [chosen, entries, memoryConflicts]);

  const resolve = useCallback(async (choice: "mine" | "current") => {
    if (!conflict) return;
    if (conflict.stored) await (await queue()).remove(conflict.entry.clientActionId);
    else setMemoryConflicts((list) => list.filter((item) => item.entry.clientActionId !== conflict.entry.clientActionId));
    setChosen(null);
    if (choice === "current") applyRecord(conflict.current);
    else await send({ ...conflict.entry, clientActionId: crypto.randomUUID(), baseVersion: conflict.current.version, state: "waiting", current: undefined, error: undefined, attempts: 0, queuedAt: Date.now() });
    await refreshEntries();
  }, [applyRecord, conflict, queue, refreshEntries, send]);

  const discard = useCallback(async (entry: QueuedAction) => { await (await queue()).remove(entry.clientActionId); await refreshEntries(); }, [queue, refreshEntries]);
  const retry = useCallback(async (entry?: QueuedAction) => {
    if (entry && entry.state !== "waiting") await (await queue()).put({ ...entry, state: "waiting", error: undefined });
    attempt.current = 0; await flush();
  }, [flush, queue]);

  const reload = useCallback(() => { setLoad("loading"); void fetchPage(null, queryRef.current); }, [fetchPage]);
  const loadMore = useCallback(() => { if (cursor) void fetchPage(cursor, queryRef.current); }, [cursor, fetchPage]);

  // First load, the stored queue, and the connection events.
  useEffect(() => {
    fetched.current = "";
    // Started after the effect returns (the reads set state when they finish).
    void Promise.resolve().then(() => fetchPage(null, ""));
    void Promise.resolve().then(refreshEntries).then(() => { if (isOnline()) void flush(); });
    const up = () => { attempt.current = 0; void flush(); if (loadRef.current === "offline") { setLoad("loading"); void fetchPage(null, queryRef.current); } };
    window.addEventListener("online", up);
    const live = setInterval(() => { if (isOnline() && document.visibilityState === "visible") void refreshLive(); }, 30_000);
    return () => { window.removeEventListener("online", up); clearInterval(live); if (timer.current) clearTimeout(timer.current); };
  }, [fetchPage, flush, refreshEntries, refreshLive]);

  // Search: the server when online (debounced), the people already in memory when offline.
  useEffect(() => {
    queryRef.current = query;
    if (!online || query === fetched.current) return;
    const handle = setTimeout(() => void fetchPage(null, query), 300);
    return () => clearTimeout(handle);
  }, [fetchPage, online, query]);

  const lastEntry = useCallback((user: string) => [...entries].reverse().find((entry) => targetUser(entry) === user) ?? null, [entries]);
  const view = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const shown = online || !needle ? records : records.filter((record) => record.name.toLowerCase().includes(needle));
    return shown.map((record) => {
      const entry = lastEntry(record.userId), choice = memoryConflicts.some((item) => targetUser(item.entry) === record.userId);
      const checkedIn = entry && entry.state === "waiting" ? entry.action === "check_in" : record.checkedIn;
      const badge: RowBadge | null = choice || entry?.state === "conflict" ? "conflict" : entry?.state === "rejected" || rowErrors[record.userId] ? "rejected" : entry ? "waiting" : sent.has(record.userId) ? "sent" : null;
      return { record, checkedIn, badge, busy: sending.has(record.userId), error: rowErrors[record.userId] ?? (entry?.state === "rejected" ? entry.error : undefined) };
    });
  }, [lastEntry, memoryConflicts, online, query, records, rowErrors, sending, sent]);

  // Every action still on the device (waiting, needing a choice or refused) counts until it is sent or discarded.
  const waiting = entries.length;
  const shownCounts = useMemo(() => {
    if (!counts) return null;
    let delta = 0;
    for (const entry of entries) {
      if (entry.state !== "waiting") continue;
      const user = targetUser(entry), record = user ? records.find((item) => item.userId === user) : null;
      if (!user) delta += entry.action === "check_in" ? 1 : 0;
      else if (record) delta += entry.action === "check_in" ? (record.checkedIn ? 0 : 1) : (record.checkedIn ? -1 : 0);
    }
    return { ...counts, checkedIn: Math.max(0, counts.checkedIn + delta) };
  }, [counts, entries, records]);

  return { rows: view, open, counts: shownCounts, cursor, query, setQuery, load, online, entries, waiting, conflict, choose: setChosen, act, resolve, discard, retry, reload, loadMore, markGoing: going };
}
