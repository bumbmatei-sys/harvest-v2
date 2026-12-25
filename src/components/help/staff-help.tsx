"use client";
/* eslint-disable @next/next/no-img-element -- a sender's picture, served per request and logged each time */
import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, Ellipsis, Flag, Lightbulb, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { StaffTitle } from "@/components/platform/staff-side-frame";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { helpLimits, helpStates, type HelpKind, type HelpState } from "@/lib/help";
import { cn } from "@/lib/utils";
import { choice, helpCard, StateBadge, Tile } from "./help-parts";
import { newDraft, PublishedEditor, type Draft } from "./staff-published";

type Row = { id: string; kind: HelpKind; state: HelpState; start: string; weight: string | null; topic: string | null; screen: string | null; createdAt: string; ministries: number };
type Report = { id: string; kind: HelpKind; state: HelpState; body: string; weight: string | null; topic: string | null; sender: string | null; ministries: number; createdAt: string;
  details: { screen: string; version: string; device: string; browser: string } | null;
  messages: { id: string; fromStaff: boolean; body: string; removed: boolean }[]; pictures: { id: string; removed: boolean }[] };
const api = "/api/platform/help";
const title = (text: string) => text.split("\n")[0].slice(0, 80);

/** Removing is kept behind "…", so it is not pressed by mistake. */
function More({ label, onRemove, className }: { label: string; onRemove: () => void; className?: string }) {
  const t = useTranslations("StaffHelp");
  return <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className={cn("size-11 shrink-0 rounded-full", className)} aria-label={label}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end"><DropdownMenuItem variant="destructive" className="min-h-11" onSelect={onRemove}><Trash2 aria-hidden="true" />{t("remove")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>;
}

export function StaffHelp({ publish }: { publish: boolean }) {
  const t = useTranslations("StaffHelp"), h = useTranslations("Help"), format = useFormatter(), request = useRequest();
  const [rows, setRows] = useState<Row[] | null>(null), [filter, setFilter] = useState<"open" | "fixed" | "all">("open"), [report, setReport] = useState<Report | null>(null);
  const [answer, setAnswer] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [draft, setDraft] = useState<Draft | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const load = useCallback(async () => {
    const list = await request<Row[]>(`${api}/reports`, { method: "GET" });
    if (list.ok) setRows(list.data); else setError(list.status === 401 ? t("signInAgain") : list.error);
  }, [request, t]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  async function act(path: string, method: "GET" | "POST" | "DELETE", body?: unknown) {
    setBusy(true); setError("");
    const result = await request<unknown>(`${api}${path}`, { method, body });
    setBusy(false);
    if (!result.ok) setError(result.status === 401 ? t("signInAgain") : result.error);
    return result;
  }
  async function open(id: string) { setAnswer(""); const r = await act(`/reports/${id}`, "GET"); if (r.ok) { setReport(r.data as Report); if (window.matchMedia("(max-width: 1023.98px)").matches) window.scrollTo({ top: 0 }); } }
  async function reply(body: { text?: string; state?: HelpState }) {
    if (!report) return;
    const r = await act(`/reports/${report.id}`, "POST", body);
    if (r.ok) { setReport(r.data as Report); if (body.text) setAnswer(""); await load(); }
  }
  async function remove(path: string) { if (!report) return; const r = await act(path, "DELETE"); if (r.ok) { const again = await act(`/reports/${report.id}`, "GET"); if (again.ok) setReport(again.data as Report); } }
  const openCount = rows?.filter((row) => row.state !== "fixed").length ?? 0;
  const shown = rows?.filter((row) => filter === "all" || (filter === "fixed") === (row.state === "fixed")) ?? [];
  const state = (kind: HelpKind, value: HelpState) => h(kind === "idea" && value === "fixed" ? "states.added" : `states.${value}`);
  const mark = (row: Row) => row.kind === "idea" ? t("idea") : row.weight ? h(`weights.${row.weight}` as "weights.going") : "";

  return <div className="space-y-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
    <div className={cn("space-y-4", report && "max-lg:hidden")}>
      <StaffTitle title={t("title")} />
      <div role="group" aria-label={t("show")} className="flex flex-wrap gap-2">{(["open", "fixed", "all"] as const).map((id) => <button key={id} type="button" aria-pressed={filter === id}
        className={cn("min-h-11 rounded-full px-4 text-[14.5px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", filter === id ? "bg-foreground/[0.07]" : "bg-card shadow-soft")} onClick={() => setFilter(id)}>
        {id === "open" ? t("open", { count: openCount }) : t(id)}</button>)}</div>
    </div>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {/* Each column scrolls by itself: the list never leaves the screen for a long report. */}
    <div className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:-m-2 lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)]", report && "lg:grid-cols-[minmax(0,1fr)_minmax(0,446px)]")}>
      <div className={cn("min-w-0 lg:max-h-full lg:overflow-y-auto lg:p-2", report && "max-lg:hidden")}>
        {!rows ? !error && <p className="flex justify-center py-10"><Spinner decorative size="sm" /></p>
          : !shown.length ? <div className={helpCard}><EmptyState illustration="helpAllWell" title={t("none")} headingLevel={2} /></div>
          : <ul className={`m-0 list-none overflow-hidden p-0 ${helpCard}`}>{shown.map((row) => <li key={row.id} className="relative not-first:before:absolute not-first:before:inset-x-3.5 not-first:before:top-0 not-first:before:border-t">
            <button type="button" data-staff-report="" aria-current={report?.id === row.id ? "true" : undefined} onClick={() => void open(row.id)}
              className="flex min-h-[68px] w-full items-center gap-3 px-3.5 py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=true]:bg-foreground/[0.05]">
              <Tile icon={row.kind === "idea" ? Lightbulb : Flag} tone={row.kind === "idea" ? "orange" : "red"} className="size-[42px]" />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{title(row.start)}</span><span className="block truncate text-[13.5px] text-muted-foreground">{row.screen ? t("ministriesScreen", { count: row.ministries, screen: row.screen }) : t("ministries", { count: row.ministries })}</span></span>
              <span className="w-24 shrink-0 text-[14.5px] text-muted-foreground max-xl:hidden">{mark(row)}</span>
              <span className="flex shrink-0 justify-end sm:w-28"><StateBadge state={row.state} label={state(row.kind, row.state)} /></span></button></li>)}</ul>}
      </div>
      {report && <div key={report.id} className="min-w-0 space-y-3 lg:flex lg:max-h-full lg:min-h-0 lg:flex-col lg:p-2">
        <Button type="button" variant="secondary" className="min-h-11 rounded-full shadow-soft lg:hidden" onClick={() => setReport(null)}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" />{t("back")}</Button>
        <section aria-label={title(report.body)} tabIndex={0} className={`space-y-4 p-[18px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:min-h-0 lg:overflow-y-auto ${helpCard}`} data-staff-open="">
          <div><h2 className="text-xl font-semibold tracking-tight">{title(report.body)}</h2>
            <p className="mt-1.5 text-[15px] text-muted-foreground">{format.dateTime(new Date(report.createdAt), { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}{report.sender && <span> {t("by", { name: report.sender })}</span>}</p></div>
          <div role="group" aria-label={t("state")} className="flex flex-wrap gap-2">{helpStates.map((id) => <button key={id} type="button" disabled={busy} aria-pressed={report.state === id} className={choice(report.state === id)} onClick={() => void reply({ state: id })}>{state(report.kind, id)}</button>)}</div>
          <div className="rounded-[18px] bg-muted px-4 py-3.5"><p className="mb-1 text-[13px] text-muted-foreground">{t("wrote")}</p><p className="whitespace-pre-wrap">{report.body}</p></div>
          {report.pictures.length > 0 && <ul className="m-0 flex list-none flex-wrap gap-3 p-0">{report.pictures.map((picture, index) => <li key={picture.id} className="relative">
            {picture.removed ? <span className="block rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{h("removed")}</span> : <>
              <a href={`${api}/pictures/${picture.id}`} target="_blank" rel="noopener" className="block overflow-hidden rounded-2xl shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><img src={`${api}/pictures/${picture.id}`} alt={h("picture", { position: index + 1 })} className="h-32 w-24 object-cover" /></a>
              <More label={t("morePicture", { position: index + 1 })} onRemove={() => void remove(`/pictures/${picture.id}`)} className="absolute end-0 top-0 bg-card/85" /></>}
          </li>)}</ul>}
          {report.details && <p className="text-[15px] text-muted-foreground">{t("detailsLine", report.details)}</p>}
          {report.messages.length > 0 && <div className="flex flex-col gap-2">{report.messages.map((message) => <div key={message.id} className={cn("flex items-center gap-1", message.fromStaff && "justify-end")}>
            <Bubble variant={message.fromStaff ? "default" : "muted"} align={message.fromStaff ? "end" : "start"}><BubbleContent className="whitespace-pre-wrap"><span className="sr-only">{t(message.fromStaff ? "weWrote" : "theyWrote")} </span>{message.removed ? h("removed") : message.body}</BubbleContent></Bubble>
            {!message.removed && !message.fromStaff && <More label={t("more")} onRemove={() => void remove(`/messages/${message.id}`)} />}
          </div>)}</div>}
          <Textarea ref={field} rows={2} value={answer} maxLength={helpLimits.text} onChange={(event) => setAnswer(event.target.value)} placeholder={t("answer")} aria-label={t("answer")} className="rounded-2xl border-0 bg-muted px-4 py-3.5 text-base" />
          <div className="flex flex-wrap gap-2.5">
            {publish && <Button type="button" variant="secondary" className="h-13 flex-1 rounded-full font-semibold" onClick={() => setDraft(newDraft("issue", true))}>{t("showKnown")}</Button>}
            <Button type="button" className="h-13 flex-1 rounded-full bg-foreground font-semibold text-background hover:bg-foreground/90" disabled={busy}
              onClick={() => { if (answer.trim()) void reply({ text: answer.trim() }); else field.current?.focus(); }}>{t("send")}</Button>
          </div>
        </section>
      </div>}
    </div>
    <PublishedEditor draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onSaved={() => setDraft(null)} />
    <p className="sr-only" role="status">{busy ? t("saving") : ""}</p>
  </div>;
}
