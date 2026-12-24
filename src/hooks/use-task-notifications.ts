"use client";
import { useCallback, useEffect, useState } from "react";
import { useRequest } from "@/hooks/use-request";
import { noticeReads } from "@/lib/notice-cache";

export type TaskNotice = { id: string; kind: "task_assigned" | "task_due" | "task_overdue"; taskId: string | null; taskTitle: string; taskStatus: string; readAt: string | null; createdAt: string; actorName: string | null;
  /** A recurring gift with no gift recorded for its due date (manual giving); the notice opens Recurring gifts. */
  givingReminder?: { recurrenceId: string; dueOn: string } };
export type TaskReminderKey = "due" | "overdue";
export type TaskNotifications = { items: TaskNotice[]; unread: number; overdue: number; preferences: Record<TaskReminderKey, boolean> };

/** How long a read started by one bell serves the other bell and later page changes (speed, 14 Dec: each section change asked twice). */
export const noticeReuseMs = 30_000;
type NoticeRead = Promise<Awaited<ReturnType<ReturnType<typeof useRequest>>>>;
const recentReads = noticeReads as Map<string, { at: number; read: NoticeRead }>;
/** Starts a read of the notices, or reuses one started under `noticeReuseMs` ago that has not failed. `fresh` always reads again (after a change). */
function readNotices(request: ReturnType<typeof useRequest>, endpoint: string, fresh: boolean): NoticeRead {
  const recent = recentReads.get(endpoint);
  if (!fresh && recent && Date.now() - recent.at < noticeReuseMs) return recent.read;
  const read: NoticeRead = request<TaskNotifications>(endpoint, { method: "GET" });
  const entry = { at: Date.now(), read };
  recentReads.set(endpoint, entry);
  // A failed read is not reused: the next page change asks again.
  void read.then((result) => { if (!result.ok && recentReads.get(endpoint) === entry) recentReads.delete(endpoint); });
  return read;
}

/**
 * My task notices in one ministry (CRM-05) and my due and overdue reminder switches, on the existing notifications routes. Shared by the CRM bell and the
 * phone Settings list. `refresh` reloads when it changes (the bell passes the path, so the badge follows assignments made elsewhere, at most
 * `noticeReuseMs` late because page changes reuse a recent read). A switch moves at once and goes back if the route refuses; the route's message
 * is kept in `error`.
 */
export function useTaskNotifications(tenantId: string, refresh?: unknown) {
  const request = useRequest(), endpoint = `/api/workspaces/${tenantId}/crm/notifications`;
  const [data, setData] = useState<TaskNotifications | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await readNotices(request, endpoint, true);
    if (result.ok) { setData(result.data as TaskNotifications); setError(""); } else setError(result.error);
  }, [request, endpoint]);
  useEffect(() => {
    let cancelled = false;
    // The desktop bell and the phone bell are both mounted (one hidden by width) and both follow the address: they share one read, and a page
    // change reads again only once the last read is `noticeReuseMs` old. Marking read and changing a reminder switch still read at once.
    readNotices(request, endpoint, false).then((result) => {
      if (cancelled) return;
      if (result.ok) { setData(result.data as TaskNotifications); setError(""); } else setError(result.error);
    });
    return () => { cancelled = true; };
  }, [request, endpoint, refresh]);
  const markAll = useCallback(async () => {
    const result = await request(endpoint, { method: "POST", body: { ids: "all" } });
    if (result.ok) void load(); else setError(result.error);
  }, [request, endpoint, load]);
  const setPreference = useCallback(async (key: TaskReminderKey, value: boolean) => {
    setData((current) => current && { ...current, preferences: { ...current.preferences, [key]: value } });
    const result = await request(`${endpoint}/preferences`, { method: "PUT", body: { [key]: value } });
    if (result.ok) { setError(""); void load(); return; }
    setData((current) => current && { ...current, preferences: { ...current.preferences, [key]: !value } });
    setError(result.error);
  }, [request, endpoint, load]);
  return { data, error, load, markAll, setPreference };
}
