"use client";
import { useEffect } from "react";
import { lastMinistryCookie } from "@/lib/ministry-landing";
import { ministryNamePrefix } from "@/lib/sign-out-keys";

/** Remembers the ministry that is open on this device, so the landing rule can send the person back to it (17 Dec 2026). Renders nothing. */
export const ministryNameKey = (tenantId: string) => `${ministryNamePrefix}${tenantId}`;
export function RememberMinistry({ tenantId, name }: { tenantId: string; name: string }) {
  useEffect(() => {
    // Kept for this tab only: if the person is removed while it is open, it can say which ministry they are no longer in.
    try { sessionStorage.setItem(ministryNameKey(tenantId), name); } catch { /* the plain refusal is shown instead */ }
    // A plain preference (a ministry id the person already belongs to); the landing rule checks membership before using it.
    document.cookie = `${lastMinistryCookie}=${encodeURIComponent(tenantId)}; path=/; max-age=31536000; samesite=lax`;
  }, [tenantId, name]);
  return null;
}
