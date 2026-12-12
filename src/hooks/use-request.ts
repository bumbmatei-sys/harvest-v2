"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, message, type MessageKey } from "@/i18n/messages";
import { reserveKeepalive } from "@/lib/keepalive";

export type RequestResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; details?: Record<string, string | number> };

/**
 * Same-origin JSON request for mutations. Errors are mapped through the message
 * catalogue so provider or database text never reaches the screen.
 */
export async function request<T>(path: string, init: { method: string; body?: unknown; headers?: Record<string, string>; keepalive?: boolean }, fallback: MessageKey = "Errors.somethingWentWrongPleaseTryAgain"): Promise<RequestResult<T>> {
  const body = init.body === undefined ? undefined : JSON.stringify(init.body);
  // keepalive is only a request: it is used while the body fits the page's keepalive budget (bytes, shared with the other requests in flight).
  const release = init.keepalive && body !== undefined ? reserveKeepalive(body) : null;
  try {
    const response = await fetch(path, { method: init.method, headers: init.body === undefined && !init.headers ? undefined : { ...(init.body === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers }, body, ...(release ? { keepalive: true } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, status: response.status, error: errorMessage(data.error, fallback), details: data.details };
    return { ok: true, data: data as T };
  } catch { return { ok: false, status: 0, error: message("Errors.couldNotConnectPleaseTryAgain") }; }
  finally { release?.(); }
}

/** request that sends an expired session back to sign-in. */
export function useRequest() {
  const router = useRouter();
  return useCallback(async <T,>(path: string, init: { method: string; body?: unknown; headers?: Record<string, string>; keepalive?: boolean }, fallback?: MessageKey) => {
    const result = await request<T>(path, init, fallback);
    if (!result.ok && result.status === 401) router.replace("/sign-in");
    return result;
  }, [router]);
}
