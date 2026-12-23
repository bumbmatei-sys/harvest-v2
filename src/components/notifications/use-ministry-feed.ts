"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRequest } from "@/hooks/use-request";
import type { FeedItem } from "@/lib/notification-feed";

/** The ministry's one notifications list. Read when the address changes (the bell's dot) and when the sheet opens; reading is optimistic. */
export function useMinistryFeed(tenantId: string, refresh: unknown) {
  const request = useRequest(), endpoint = `/api/workspaces/${tenantId}/notifications`;
  const [items, setItems] = useState<FeedItem[] | null>(null), [total, setTotal] = useState(0), [error, setError] = useState("");
  const t = useTranslations("Notifications");
  const load = useCallback(async () => {
    const result = await request<{ items: FeedItem[]; unread: number }>(endpoint, { method: "GET" });
    if (result.ok) { const data = result.data as { items: FeedItem[]; unread: number }; setItems(data.items); setTotal(data.unread); setError(""); } else setError(result.error || t("failed"));
  }, [request, endpoint, t]);
  useEffect(() => { void Promise.resolve().then(load); }, [load, refresh]);
  // Kept alive so marking still happens when the row's page replaces this one.
  const send = useCallback((body: unknown) => fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true })
    .then((response) => { if (!response.ok) setError(t("failed")); }, () => setError(t("failed"))), [endpoint, t]);
  const read = useCallback((item: FeedItem) => {
    if (!item.unread) return;
    setItems((current) => current && current.map((other) => other.id === item.id && other.source === item.source ? { ...other, unread: false } : other));
    setTotal((count) => Math.max(0, count - 1));
    void send({ source: item.source, id: item.id });
  }, [send]);
  const readAll = useCallback(async () => {
    setItems((current) => current && current.map((other) => ({ ...other, unread: false })));
    setTotal(0);
    await send({ all: true });
    await load();
  }, [send, load]);
  return { items, unread: total, error, load, read, readAll };
}
