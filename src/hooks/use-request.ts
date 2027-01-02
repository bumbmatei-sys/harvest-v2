"use client";
import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { requestError, sharedMessage, type ErrorFallback } from "@/i18n/errors";
import { reserveKeepalive } from "@/lib/keepalive";
import { timeLimit } from "@/lib/time-limit";
import { pagePersonHeader } from "@/lib/page-person";
import { afterRefusal, pagePerson, rememberPerson, savingByItself } from "@/lib/session-held";

export type RequestResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; details?: Record<string, string | number> };

/**
 * Same-origin JSON request for mutations. Errors are mapped through the message
 * catalogue so provider or database text never reaches the screen.
 */
export async function request<T>(path: string, init: { method: string; body?: unknown; headers?: Record<string, string>; keepalive?: boolean; signal?: AbortSignal; /** Each try gets this long, in ms. */ limit?: number }, fallback: ErrorFallback = "Errors.somethingWentWrongPleaseTryAgain"): Promise<RequestResult<T>> {
  const body = init.body === undefined ? undefined : JSON.stringify(init.body);
  // keepalive is only a request: it is used while the body fits the page's keepalive budget (bytes, shared with the other requests in flight).
  const release = init.keepalive && body !== undefined ? reserveKeepalive(body) : null, person = pagePerson();
  const limited = init.limit ? timeLimit(init.limit) : null, signal = limited?.signal ?? init.signal;
  try {
    const response = await fetch(path, { method: init.method, headers: init.body === undefined && !init.headers && !person ? undefined : { ...(init.body === undefined ? {} : { "Content-Type": "application/json" }), ...(person ? { [pagePersonHeader]: person } : {}), ...init.headers }, body, ...(release ? { keepalive: true } : {}), ...(signal ? { signal } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, status: response.status, error: requestError(data.error, fallback), details: data.details };
    return { ok: true, data: data as T };
  } catch { return { ok: false, status: 0, error: sharedMessage("Errors.couldNotConnectPleaseTryAgain") }; }
  finally { release?.(); limited?.done(); }
}

/**
 * request that deals with an ended session. A signed-in person keeps the page and what they wrote: a pressed save waits while they sign in again and is
 * then sent once more (lib/session-held). A visitor goes to sign-in.
 */
export function useRequest() {
  const router = useRouter();
  useEffect(() => { rememberPerson(); }, []);
  return useCallback(async <T,>(path: string, init: { method: string; body?: unknown; headers?: Record<string, string>; keepalive?: boolean; signal?: AbortSignal; limit?: number }, fallback?: ErrorFallback) => {
    const quiet = savingByItself();
    for (let again = false; ; again = true) {
      const result = await request<T>(path, init, fallback);
      // Removed from the ministry while the page was open: draw it again, and it says so.
      if (!result.ok && result.status === 403 && result.details?.code === "NOT_A_MEMBER") router.refresh();
      if (result.ok || result.status !== 401) return result;
      const next = await afterRefusal(init.method !== "GET", quiet, again);
      if (next === "again" && !init.signal?.aborted) continue;
      if (next === "leave") router.replace("/sign-in");
      return result;
    }
  }, [router]);
}
