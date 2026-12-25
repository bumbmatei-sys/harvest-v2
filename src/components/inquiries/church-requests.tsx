"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Ellipsis, Inbox, Mail } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { requestDay } from "@/components/inquiries/request-card";
import { requestsChanged } from "@/components/inquiries/use-request-count";
import type { ChurchInquiry } from "@/lib/inquiries";
import { notify } from "@/lib/toast";

/** What people asked this church: contact or a visit. Answered here, on the request itself; nothing is emailed. */
export function ChurchRequests({ base }: { base: string }) {
  const t = useTranslations("Requests"), shared = useTranslations("Inquiries"), locale = useLocale();
  const [items, setItems] = useState<ChurchInquiry[] | "loading" | "failed">("loading"), [replies, setReplies] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const response = await fetch(base, { cache: "no-store" }).catch(() => null);
    setItems(response?.ok ? (await response.json() as { items: ChurchInquiry[] }).items : "failed");
  }, [base]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  async function act(id: string, action: "accept" | "decline" | "block") {
    const response = await fetch(`${base}/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reply: action === "block" ? "" : replies[id]?.trim() ?? "" }) }).catch(() => null);
    if (!response?.ok) notify.error(shared(response?.status === 409 ? "closed" : "failed"));
    await load();
    window.dispatchEvent(new Event(requestsChanged));
  }
  if (items === "loading") return <div aria-busy="true" className="space-y-3">{[0, 1].map((row) => <Skeleton key={row} className="h-32 w-full" />)}</div>;
  if (items === "failed") return <Alert variant="destructive" role="alert"><AlertDescription className="flex items-center justify-between gap-3">{shared("failed")}<Button type="button" variant="outline" className="min-h-11" onClick={() => void load()}>{t("retry")}</Button></AlertDescription></Alert>;
  if (!items.length) return <EmptyState illustration="emptyMessages" icon={Inbox} title={t("empty")} />;
  // The person's name; a shared address is its own link under the title.
  const who = (item: ChurchInquiry) => item.name || t("aPerson");
  return <ul className="space-y-3" data-church-requests="">{items.map((item) => <li key={item.id}><Card className="gap-3 px-4 py-4" data-request="">
    <div className="flex items-center gap-2">
      <h2 className="min-w-0 flex-1 truncate font-medium">{who(item)}</h2>
      {item.status !== "sent" && <Badge variant="secondary">{shared(`statuses.${item.status}`)}</Badge>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={shared("actions", { name: who(item) })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => void act(item.id, "block")}>{t("block")}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
    </div>
    <p className="text-sm text-muted-foreground">{[t(`purposes.${item.purpose}`), item.visitOn ? requestDay(item.visitOn, locale) : new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(item.createdAt))].join(" · ")}</p>
    <p className="text-sm whitespace-pre-line break-words">{item.message}</p>
    {item.email && <a href={`mailto:${item.email}`} title={item.email} className="flex min-h-11 min-w-0 items-center gap-2 text-sm underline underline-offset-2"><Mail aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{item.email}</span></a>}
    {item.reply && <p className="rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-line break-words">{item.reply}</p>}
    {item.status === "sent" && <>
      <Textarea aria-label={shared("reply")} placeholder={shared("reply")} rows={2} maxLength={1000} value={replies[item.id] ?? ""} onChange={(event) => setReplies({ ...replies, [item.id]: event.target.value })} />
      <div className="grid grid-cols-2 gap-3 sm:flex sm:justify-end">
        <Button type="button" variant="outline" className="h-11 min-h-11" onClick={() => void act(item.id, "decline")}>{shared("decline")}</Button>
        <Button type="button" className="h-11 min-h-11" onClick={() => void act(item.id, "accept")}>{shared("accept")}</Button>
      </div>
    </>}
  </Card></li>)}</ul>;
}
