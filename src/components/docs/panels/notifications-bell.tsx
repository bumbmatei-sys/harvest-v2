"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDocsCall } from "@/components/docs/docs-api";
import { docHref } from "@/lib/docs-list";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import type { NotificationRow } from "@/server/docs-notify";

type Data = { items: NotificationRow[]; unread: number };

// The page header and the list each draw a bell; bells that appear together share one read.
const reading = new Map<string, Promise<unknown>>();
function together<T>(key: string, read: () => Promise<T>): Promise<T> {
  let running = reading.get(key) as Promise<T> | undefined;
  if (!running) { running = read().finally(() => reading.delete(key)); reading.set(key, running); }
  return running;
}

/** Mentions, replies, assignments and shares, read once on mount and again when the list opens. */
export function useDocsNotifications(tenantId: string) {
  const call = useDocsCall(tenantId);
  const [data, setData] = useState<Data | null>(null);
  const load = useCallback(async () => { const r = await call<Data>("GET", "/notifications"); if (r.ok) setData(r.data); }, [call]);
  useEffect(() => { let live = true; together(tenantId, () => call<Data>("GET", "/notifications")).then((r) => { if (live && r.ok) setData(r.data); }); return () => { live = false; }; }, [call, tenantId]);
  const markAll = useCallback(async () => { await call("POST", "/notifications", { ids: "all" }); void load(); }, [call, load]);
  return { data, unread: data?.unread ?? 0, load, markAll };
}

function NotificationItems({ tenantId, items, onOpen }: { tenantId: string; items: NotificationRow[] | undefined; onOpen: () => void }) {
  const t = useTranslations("Docs"), moment = useMoment();
  if (items && items.length === 0) return <p className="p-4 text-sm text-muted-foreground">{t("noNotifications")}</p>;
  return <ul className="max-h-80 overflow-y-auto">{items?.map((n) => <li key={n.id}><Link href={docHref(tenantId, n.docId, n.pageId ?? undefined)} onClick={onOpen} className="block min-h-11 px-3 py-2 text-sm hover:bg-accent">
    <span className={n.readAt ? "" : "font-medium"}>{t(`notification.${n.kind}`, { name: n.actorName, doc: n.docTitle || t("untitled") })}</span>
    <span className="block text-xs text-muted-foreground">{moment(new Date(n.createdAt), { dateStyle: "medium", timeStyle: "short" })}</span></Link></li>)}</ul>;
}

/** The Docs bell: mentions, replies, assignments and shares, in the app only. */
export function NotificationsBell({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Docs"), { data, unread, load, markAll } = useDocsNotifications(tenantId);
  const [open, setOpen] = useState(false);
  return <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) void load(); }}>
    <PopoverTrigger asChild><Button type="button" variant="ghost" className="min-h-11 gap-1 px-2" aria-label={unread ? t("notificationsUnread", { count: unread }) : t("notifications")}><Bell aria-hidden="true" /><span className="text-sm tabular-nums" aria-hidden="true">{unread}</span></Button></PopoverTrigger>
    <PopoverContent align="end" className="w-80 p-0">
      <div className="flex items-center justify-between border-b px-3 py-2"><p className="text-sm font-medium">{t("notifications")}</p>{unread > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => void markAll()}>{t("markAllRead")}</Button>}</div>
      <NotificationItems tenantId={tenantId} items={data?.items} onOpen={() => setOpen(false)} />
    </PopoverContent>
  </Popover>;
}

/** The same list as a phone sheet, opened by the ••• row (the phone Docs list shows no bell). */
export function NotificationsSheet({ tenantId, open, onOpenChange, notifications }: { tenantId: string; open: boolean; onOpenChange: (open: boolean) => void; notifications: ReturnType<typeof useDocsNotifications> }) {
  const t = useTranslations("Docs"), { data, unread, markAll } = notifications;
  return <PhoneSheet open={open} onOpenChange={onOpenChange}><PhoneSheetContent title={t("notifications")} closeLabel={t("close")}>
    {unread > 0 && <Button type="button" variant="ghost" className="min-h-11 self-end" onClick={() => void markAll()}>{t("markAllRead")}</Button>}
    <NotificationItems tenantId={tenantId} items={data?.items} onOpen={() => onOpenChange(false)} />
  </PhoneSheetContent></PhoneSheet>;
}
