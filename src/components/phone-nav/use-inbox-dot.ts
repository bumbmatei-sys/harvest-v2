"use client";
import { useEffect, useSyncExternalStore } from "react";

/**
 * The phone dock's Inbox dot. Asking reads the social inbox and every joined community's chat, so it is asked once at opening, on returning to the app,
 * after the inbox was open, and otherwise at most once a minute. Answers are kept per person and ministry: one never shows another's dot.
 */
const minute = 60_000;
const answers = new Map<string, { at: number; unread: boolean; inInbox: boolean }>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

function ask(key: string, tenantId: string) {
  const entry = answers.get(key) ?? { at: 0, unread: false, inInbox: false };
  entry.at = Date.now();
  answers.set(key, entry);
  // A refused or failed read shows no dot.
  void fetch(`/api/workspaces/${tenantId}/home/unread`, { cache: "no-store" }).then((response) => (response.ok ? response.json() : null))
    .then((body: { unread: boolean } | null) => { entry.unread = body?.unread === true; listeners.forEach((listener) => listener()); }).catch(() => undefined);
}

export function useInboxDot(user: string, tenantId: string, pathname: string, inboxOpen: boolean) {
  const key = `${user}:${tenantId}`;
  useEffect(() => {
    const last = answers.get(key);
    if (!last || (last.inInbox && !inboxOpen) || Date.now() - last.at >= minute) ask(key, tenantId);
    answers.get(key)!.inInbox = inboxOpen;
  }, [key, tenantId, pathname, inboxOpen]);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") ask(key, tenantId); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [key, tenantId]);
  return useSyncExternalStore(subscribe, () => answers.get(key)?.unread ?? false, () => false);
}
