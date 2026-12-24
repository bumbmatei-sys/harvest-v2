"use client";
import { useCallback, useEffect, useState } from "react";
import { useRequest } from "@/hooks/use-request";

/** The per-area notification switches (migration 0207), in the order the phone Settings list shows them. */
export const notificationAreas = ["communities", "office", "social", "taskAssignments", "volunteers", "ministryAdministration"] as const;
export type NotificationArea = typeof notificationAreas[number];
/** Fired on the window after an area switch is saved, for the rows it also turns off. */
export const notificationAreasChanged = "harvest:notification-areas";
type Answer = { preferences: Record<NotificationArea, boolean> };

/**
 * My notification switches per area in one ministry, on the existing preferences route (GET, and PUT with only the changed area). A switch moves at
 * once and goes back if the route refuses; the route's message is kept in `error`. Turning an area off also stops its email where that area sends any.
 */
export function useNotificationAreas(tenantId: string) {
  const request = useRequest(), endpoint = `/api/workspaces/${tenantId}/notifications/preferences`;
  const [data, setData] = useState<Answer["preferences"] | null>(null), [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    request<Answer>(endpoint, { method: "GET" }).then((result) => {
      if (cancelled) return;
      if (result.ok) { setData(result.data.preferences); setError(""); } else setError(result.error);
    });
    return () => { cancelled = true; };
  }, [request, endpoint]);
  const setArea = useCallback(async (area: NotificationArea, value: boolean) => {
    setData((current) => current && { ...current, [area]: value });
    const result = await request<Answer>(endpoint, { method: "PUT", body: { [area]: value } });
    if (result.ok) { setData(result.data.preferences); setError(""); window.dispatchEvent(new Event(notificationAreasChanged)); return; }
    setData((current) => current && { ...current, [area]: !value });
    setError(result.error);
  }, [request, endpoint]);
  return { data, error, setArea };
}
