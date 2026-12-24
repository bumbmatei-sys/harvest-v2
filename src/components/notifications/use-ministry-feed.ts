"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { noticeReuseMs } from "@/hooks/use-task-notifications";
import { useRequest } from "@/hooks/use-request";
import { noticeFeeds } from "@/lib/notice-cache";
import type { FeedItem } from "@/lib/notification-feed";

type Feed = { items: FeedItem[] | null; unread: number; error: string };
type Store = { feed: Feed; at: number; reading: number; changes: number; listeners: Set<() => void> };
const empty: Feed = { items: null, unread: 0, error: "" };
// One list per ministry for the phone bell and the desktop bell, which are both mounted (one hidden by width).
const stores = noticeFeeds as Map<string, Store>;
function storeFor(endpoint: string) {
  let store = stores.get(endpoint);
  if (!store) stores.set(endpoint, store = { feed: empty, at: 0, reading: 0, changes: 0, listeners: new Set() });
  return store;
}
function publish(store: Store, feed: Partial<Feed>) {
  store.feed = { ...store.feed, ...feed };
  store.listeners.forEach((listener) => listener());
}

/**
 * The ministry's one notifications list, shared by both bells. A page change reads again only once the last read is `noticeReuseMs` old; opening the
 * sheet and changing a reminder switch read at once. Reading a notice is optimistic and shows in both bells at once.
 */
export function useMinistryFeed(tenantId: string, refresh: unknown) {
  const request = useRequest(), endpoint = `/api/workspaces/${tenantId}/notifications`;
  const store = storeFor(endpoint);
  const feed = useSyncExternalStore(useCallback((listener: () => void) => { store.listeners.add(listener); return () => { store.listeners.delete(listener); }; }, [store]), () => store.feed, () => empty);
  const t = useTranslations("Notifications");
  const readFeed = useCallback(async (fresh: boolean) => {
    const target = storeFor(endpoint);
    if (!fresh && Date.now() - target.at < noticeReuseMs) return;
    target.at = Date.now();
    const turn = ++target.reading, changes = target.changes;
    const result = await request<{ items: FeedItem[]; unread: number }>(endpoint, { method: "GET" });
    if (turn !== target.reading) return;
    // A failed read is not reused, nor is one that a notice was read during: the next page change asks again.
    if (!result.ok) { target.at = 0; publish(target, { error: result.error || t("failed") }); return; }
    if (changes !== target.changes) { target.at = 0; return; }
    publish(target, { ...(result.data as { items: FeedItem[]; unread: number }), error: "" });
  }, [request, endpoint, t]);
  const load = useCallback(() => readFeed(true), [readFeed]);
  useEffect(() => { void Promise.resolve().then(() => readFeed(false)); }, [readFeed, refresh]);
  // Kept alive so marking still happens when the row's page replaces this one.
  const send = useCallback((body: unknown) => {
    const target = storeFor(endpoint);
    const failed = () => { target.at = 0; publish(target, { error: t("failed") }); };
    return fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true })
      .then((response) => { if (!response.ok) failed(); }, failed);
  }, [endpoint, t]);
  const read = useCallback((item: FeedItem) => {
    if (!item.unread) return;
    const target = storeFor(endpoint);
    target.changes++;
    publish(target, { unread: Math.max(0, target.feed.unread - 1),
      items: target.feed.items && target.feed.items.map((other) => other.id === item.id && other.source === item.source ? { ...other, unread: false } : other) });
    void send({ source: item.source, id: item.id });
  }, [send, endpoint]);
  const readAll = useCallback(async () => {
    const target = storeFor(endpoint);
    target.changes++;
    publish(target, { unread: 0, items: target.feed.items && target.feed.items.map((other) => ({ ...other, unread: false })) });
    await send({ all: true });
    await load();
  }, [send, load, endpoint]);
  return { items: feed.items, unread: feed.unread, error: feed.error, load, read, readAll };
}
