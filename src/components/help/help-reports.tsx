"use client";
/* eslint-disable @next/next/no-img-element -- the person's own pictures, served per request and never optimised */
import { useCallback, useEffect, useState } from "react";
import { useTranslations, useFormatter } from "next-intl";
import { ArrowUp, Flag, Lightbulb, Wheat } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import { helpLimits, helpStates, type HelpReport, type HelpReportRow } from "@/lib/help";
import { cn } from "@/lib/utils";
import { helpCard, StateBadge, Tile, useDay } from "./help-parts";

export const firstLine = (text: string) => text.split("\n")[0].slice(0, 80);
const loading = <p className="flex justify-center py-10"><Spinner decorative size="sm" /></p>;

/** "Your reports": the open ones, then the done ones. */
export function HelpReports({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTranslations("Help"), day = useDay(), request = useRequest();
  const [rows, setRows] = useState<HelpReportRow[] | null>(null), [error, setError] = useState("");
  useEffect(() => { let live = true; void request<HelpReportRow[]>("/api/help/reports", { method: "GET" }).then((r) => { if (!live) return; if (r.ok) setRows(r.data); else setError(r.error); }); return () => { live = false; }; }, [request]);
  if (error) return <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>;
  if (!rows) return loading;
  if (!rows.length) return <EmptyState illustration="emptyList" title={t("noReports")} headingLevel={3} />;
  return <div className="space-y-4" data-help-reports="">{([["open", rows.filter((r) => r.state !== "fixed")], ["done", rows.filter((r) => r.state === "fixed")]] as const).map(([group, list]) => list.length > 0 && <section key={group} className="space-y-2">
    <h3 className="px-1 text-sm text-muted-foreground">{t(`groups.${group}`)}</h3>
    <ul className={`m-0 list-none divide-y px-3 py-0 ${helpCard}`}>{list.map((row) => <li key={row.id}>
      <button type="button" data-help-report="" onClick={() => onOpen(row.id)} className="flex min-h-18 w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <Tile icon={row.kind === "idea" ? Lightbulb : Flag} tone={row.kind === "idea" ? "orange" : "red"} />
        <span className="min-w-0 flex-1"><span className="line-clamp-2 font-semibold">{firstLine(row.start)}</span><span className="block text-sm text-muted-foreground">{day(row.createdAt)}{row.unread && <span className="font-medium text-primary"> {t("newAnswer")}</span>}</span></span>
        <StateBadge state={row.state} label={t(row.kind === "idea" && row.state === "fixed" ? "states.added" : `states.${row.state}`)} />
      </button></li>)}</ul>
  </section>)}</div>;
}

/** One report: where it stands, the conversation, and a further message. */
export function HelpReportView({ id }: { id: string }) {
  const t = useTranslations("Help"), format = useFormatter(), request = useRequest();
  const [report, setReport] = useState<HelpReport | null>(null), [error, setError] = useState(""), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await request<HelpReport>(`/api/help/reports/${id}`, { method: "GET" }); if (r.ok) setReport(r.data); else setError(r.error); }, [id, request]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  if (!report) return error ? <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert> : loading;
  const reached = helpStates.indexOf(report.state);
  async function send() {
    setBusy(true); setError("");
    const r = await request<HelpReport>(`/api/help/reports/${id}`, { method: "POST", body: { text: text.trim() } });
    setBusy(false);
    if (r.ok) { setReport(r.data); setText(""); } else setError(r.error);
  }
  return <div className="flex min-h-full flex-col gap-4" data-help-view="">
    <div className={`space-y-3 p-4 ${helpCard}`}>
      <div><h3 className="text-lg font-semibold">{firstLine(report.text)}</h3><p className="text-sm text-muted-foreground">{t("sentAt", { when: format.dateTime(new Date(report.createdAt), { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) })}</p></div>
      <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0">{helpStates.map((state, at) => <li key={state} aria-current={state === report.state ? "step" : undefined} className="grid gap-1.5 text-center text-xs font-medium">
        <span aria-hidden="true" className={cn("h-1.5 rounded-full", at <= reached ? "bg-[var(--hv-tile-green)]" : "bg-muted")} />
        <span className={at <= reached ? "text-foreground" : "text-muted-foreground"}>{t(report.kind === "idea" && state === "fixed" ? "states.added" : `states.${state}`)}</span></li>)}</ol>
    </div>
    <h3 className="px-1 text-sm text-muted-foreground">{t("conversation")}</h3>
    <div className="flex flex-col gap-2">
      <Bubble align="end"><BubbleContent className="whitespace-pre-wrap">{report.text}</BubbleContent></Bubble>
      {report.pictures.length > 0 && <ul className="m-0 flex list-none flex-wrap justify-end gap-2 p-0">{report.pictures.map((picture, index) => <li key={picture.id}>
        {picture.removed ? <span className="block rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{t("removed")}</span>
          : <img src={`/api/help/pictures/${picture.id}`} alt={t("picture", { position: index + 1 })} className="h-28 w-20 rounded-xl object-cover" />}</li>)}</ul>}
      {report.messages.map((message) => message.fromHarvest
        ? <div key={message.id} className="flex items-end gap-2" data-help-answer=""><Wheat aria-hidden="true" className="size-5 shrink-0 text-[var(--hv-tile-orange)]" />
            <Bubble variant="outline"><BubbleContent className="whitespace-pre-wrap"><span className="sr-only">{t("fromHarvest")} </span>{message.removed ? t("removed") : message.text}</BubbleContent></Bubble></div>
        : <Bubble key={message.id} align="end"><BubbleContent className="whitespace-pre-wrap">{message.removed ? t("removed") : message.text}</BubbleContent></Bubble>)}
    </div>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <form className="mt-auto flex items-center gap-2 pt-2 lg:sticky lg:-bottom-6 lg:-mb-6 lg:bg-[var(--st-bg)] lg:pt-3 lg:pb-6" onSubmit={(event) => { event.preventDefault(); if (text.trim()) void send(); }}>
      <Input value={text} maxLength={helpLimits.text} onChange={(event) => setText(event.target.value)} placeholder={t("writeMessage")} aria-label={t("writeMessage")} className="h-12 rounded-full bg-card px-4 shadow-soft" />
      <Button type="submit" size="icon" className="size-12 shrink-0 rounded-full" aria-label={t("send")} disabled={busy || !text.trim()}><ArrowUp aria-hidden="true" /></Button>
    </form>
  </div>;
}
