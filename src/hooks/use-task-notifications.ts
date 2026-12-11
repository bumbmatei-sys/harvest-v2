"use client";
import { useCallback, useEffect, useState } from "react";
import { useRequest } from "@/hooks/use-request";

export type TaskNotice = { id: string; kind: "task_assigned" | "task_due" | "task_overdue"; taskId: string | null; taskTitle: string; taskStatus: string; readAt: string | null; createdAt: string; actorName: string | null;
  /** A recurring gift with no gift recorded for its due date (manual giving); the notice opens Recurring gifts. */
  givingReminder?: { recurrenceId: string; dueOn: string } };
export type TaskReminderKey = "due" | "overdue";
export type TaskNotifications = { items: TaskNotice[]; unread: number; overdue: number; preferences: Record<TaskReminderKey, boolean> };

/**
 * My task notices in one ministry (CRM-05) and my due and overdue reminder switches, on the existing notifications routes. Shared by the CRM bell and the
 * phone Settings list. `refresh` reloads when it changes (the bell passes the path, so the badge follows assignments made elsewhere).
 * A switch moves at once and goes back if the route refuses; the route's message is kept in `error`.
 */
export function useTaskNotifications(tenantId: string, refresh?: unknown) {
  const request = useRequest(), endpoint = `/api/workspaces/${tenantId}/crm/notifications`;
  const [data, setData] = useState<TaskNotifications | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await request<TaskNotifications>(endpoint, { method: "GET" });
    if (result.ok) { setData(result.data); setError(""); } else setError(result.error);
  }, [request, endpoint]);
  useEffect(() => {
    let cancelled = false;
    request<TaskNotifications>(endpoint, { method: "GET" }).then((result) => {
      if (cancelled) return;
      if (result.ok) { setData(result.data); setError(""); } else setError(result.error);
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
