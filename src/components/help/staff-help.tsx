"use client";
/* eslint-disable @next/next/no-img-element -- a sender's picture, served per request and logged each time */
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Flag, Lightbulb, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { illustrationGroups } from "@/components/illustration/illustrations";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { helpLimits, helpStates, type HelpKind, type HelpState } from "@/lib/help";
import { choice, helpCard, StateBadge, Tile } from "./help-parts";

type Row = { id: string; kind: HelpKind; state: HelpState; start: string; weight: string | null; topic: string | null; screen: string | null; createdAt: string; ministries: number };
type Report = { id: string; kind: HelpKind; state: HelpState; body: string; weight: string | null; topic: string | null; sender: string | null; ministries: number; createdAt: string;
  details: { screen: string; version: string; device: string; browser: string } | null;
  messages: { id: string; fromStaff: boolean; body: string; removed: boolean }[]; pictures: { id: string; removed: boolean }[] };
type Published = { issues: { id: string; title: string; body: string; state: HelpState; published: boolean; count: number }[]; news: { id: string; title: string; body: string; picture: string | null; published: boolean }[] };
const api = "/api/platform/help";

export function StaffHelp({ publish }: { publish: boolean }) {
  const t = useTranslations("StaffHelp"), h = useTranslations("Help"), format = useFormatter(), request = useRequest();
  const [rows, setRows] = useState<Row[] | null>(null), [filter, setFilter] = useState<"open" | "fixed" | "all">("open"), [report, setReport] = useState<Report | null>(null);
  const [published, setPublished] = useState<Published | null>(null), [answer, setAnswer] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [draft, setDraft] = useState<{ kind: "issue" | "news"; id: string | null; title: string; text: string; state: HelpState; published: boolean; picture: string | null } | null>(null);
  const load = useCallback(async () => {
    const [list, pages] = await Promise.all([request<Row[]>(`${api}/reports`, { method: "GET" }), request<Published>(`${api}/published`, { method: "GET" })]);
    if (list.ok) setRows(list.data); else setError(list.status === 401 ? t("signInAgain") : list.error);
    if (pages.ok) setPublished(pages.data);
  }, [request, t]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  async function act(path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown) {
    setBusy(true); setError("");
    const result = await request<unknown>(`${api}${path}`, { method, body });
    setBusy(false);
    if (!result.ok) setError(result.status === 401 ? t("signInAgain") : result.error);
    return result;
  }
  async function open(id: string) { setAnswer(""); setDraft(null); const r = await act(`/reports/${id}`, "GET"); if (r.ok) setReport(r.data as Report); }
  async function reply(body: { text?: string; state?: HelpState }) {
    if (!report) return;
    const r = await act(`/reports/${report.id}`, "POST", body);
    if (r.ok) { setReport(r.data as Report); if (body.text) setAnswer(""); await load(); }
  }
  async function remove(path: string) { if (!report) return; const r = await act(path, "DELETE"); if (r.ok) await open(report.id); }
  async function save() {
    if (!draft) return;
    const r = await act("/published", "PUT", { kind: draft.kind, id: draft.id, title: draft.title, text: draft.text, published: draft.published, ...(draft.kind === "issue" ? { state: draft.state } : { picture: draft.picture }) });
    if (r.ok) { setDraft(null); await load(); }
  }
  const openCount = rows?.filter((row) => row.state !== "fixed").length ?? 0;
  const shown = rows?.filter((row) => filter === "all" || (filter === "fixed") === (row.state === "fixed")) ?? [];
  const title = (text: string) => text.split("\n")[0].slice(0, 80);
  const state = (kind: HelpKind, value: HelpState) => h(kind === "idea" && value === "fixed" ? "states.added" : `states.${value}`);
  const mark = (row: Row) => row.kind === "idea" ? t("idea") : row.weight ? h(`weights.${row.weight}` as "weights.going") : "";

  return <div className="space-y-5">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div role="group" aria-label={t("show")} className="flex flex-wrap gap-2">{(["open", "fixed", "all"] as const).map((id) => <button key={id} type="button" aria-pressed={filter === id} className={choice(filter === id)} onClick={() => setFilter(id)}>
      {id === "open" ? t("open", { count: openCount }) : t(id)}</button>)}</div>
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      {!rows ? <p className="flex justify-center py-10"><Spinner decorative size="sm" /></p> : !shown.length ? <p className="text-sm text-muted-foreground">{t("none")}</p>
        : <ul className={`m-0 list-none divide-y px-3 py-0 ${helpCard}`}>{shown.map((row) => <li key={row.id}><button type="button" data-staff-report="" aria-current={report?.id === row.id ? "true" : undefined} onClick={() => void open(row.id)}
          className="flex min-h-18 w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Tile icon={row.kind === "idea" ? Lightbulb : Flag} tone={row.kind === "idea" ? "orange" : "red"} />
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{title(row.start)}</span><span className="block truncate text-sm text-muted-foreground">{row.screen ? t("ministriesScreen", { count: row.ministries, screen: row.screen }) : t("ministries", { count: row.ministries })}</span></span>
          <span className="shrink-0 text-sm text-muted-foreground max-sm:hidden">{mark(row)}</span><StateBadge state={row.state} label={state(row.kind, row.state)} /></button></li>)}</ul>}
      {report && <section aria-label={title(report.body)} className={`space-y-3 p-4 ${helpCard}`} data-staff-open="">
        <div><h2 className="text-lg font-semibold">{title(report.body)}</h2><p className="text-sm text-muted-foreground">{format.dateTime(new Date(report.createdAt), { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}{report.sender && <span> {t("by", { name: report.sender })}</span>}</p></div>
        <div role="group" aria-label={t("state")} className="flex flex-wrap gap-2">{helpStates.map((id) => <button key={id} type="button" disabled={busy} aria-pressed={report.state === id} className={choice(report.state === id)} onClick={() => void reply({ state: id })}>{state(report.kind, id)}</button>)}</div>
        <div className="rounded-2xl bg-muted p-3"><p className="text-xs text-muted-foreground">{t("wrote")}</p><p className="whitespace-pre-wrap">{report.body}</p></div>
        {report.pictures.length > 0 && <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{report.pictures.map((picture, index) => <li key={picture.id} className="space-y-1">
          {picture.removed ? <span className="block rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{h("removed")}</span> : <>
            <a href={`${api}/pictures/${picture.id}`} target="_blank" rel="noopener" className="block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><img src={`${api}/pictures/${picture.id}`} alt={h("picture", { position: index + 1 })} className="h-28 w-20 rounded-xl object-cover" /></a>
            <Button type="button" variant="ghost" size="icon" className="size-11 text-destructive" aria-label={t("removePicture", { position: index + 1 })} onClick={() => void remove(`/pictures/${picture.id}`)}><Trash2 aria-hidden="true" /></Button></>}
        </li>)}</ul>}
        {report.details && <p className="text-sm text-muted-foreground">{t("detailsLine", report.details)}</p>}
        {report.messages.map((message) => <div key={message.id} className="flex items-start gap-2 rounded-2xl border p-3">
          <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{t(message.fromStaff ? "weWrote" : "theyWrote")}</p><p className="whitespace-pre-wrap">{message.removed ? h("removed") : message.body}</p></div>
          {!message.removed && !message.fromStaff && <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-destructive" aria-label={t("removeMessage")} onClick={() => void remove(`/messages/${message.id}`)}><Trash2 aria-hidden="true" /></Button>}
        </div>)}
        <Textarea rows={2} value={answer} maxLength={helpLimits.text} onChange={(event) => setAnswer(event.target.value)} placeholder={t("answer")} aria-label={t("answer")} className="rounded-2xl bg-muted" />
        <div className="flex flex-wrap gap-2">
          {publish && <Button type="button" variant="secondary" className="min-h-11 flex-1 rounded-full" onClick={() => setDraft({ kind: "issue", id: null, title: "", text: "", state: "working", published: true, picture: null })}>{t("showKnown")}</Button>}
          <Button type="button" className="min-h-11 flex-1 rounded-full" disabled={busy || !answer.trim()} onClick={() => void reply({ text: answer.trim() })}>{t("send")}</Button>
        </div>
      </section>}
    </div>
    {published && <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">{([["issue", h("knownIssues"), published.issues], ["news", h("whatsNew"), published.news]] as const).map(([kind, label, items]) => <section key={kind} className="space-y-2" data-staff-published={kind}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{label}</h2>
        {publish && <Button type="button" variant="secondary" className="min-h-11 rounded-full" onClick={() => setDraft({ kind, id: null, title: "", text: "", state: "working", published: false, picture: null })}>{t("add", { list: label })}</Button>}</div>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">{t("nothing")}</p> : <ul className={`m-0 list-none divide-y px-3 py-0 ${helpCard}`}>{items.map((item) => <li key={item.id} className="flex min-h-14 items-center gap-3 py-2">
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.title}</span><span className="block text-sm text-muted-foreground">{t(item.published ? "shownNow" : "draft")}{"count" in item && <span className="ms-2">{t("meToo", { count: item.count })}</span>}</span></span>
        {publish && <Button type="button" variant="ghost" className="min-h-11" aria-label={t("editNamed", { title: item.title })} onClick={() => setDraft({ kind, id: item.id, title: item.title, text: item.body, state: "state" in item ? item.state : "working", published: item.published, picture: "picture" in item ? item.picture : null })}>{t("edit")}</Button>}
      </li>)}</ul>}
    </section>)}</div>}
    {draft && <form className={`max-w-xl space-y-3 p-4 ${helpCard}`} data-staff-draft="" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <h2 className="text-lg font-semibold">{h(draft.kind === "issue" ? "knownIssues" : "whatsNew")}</h2>
      <p className="text-sm text-muted-foreground">{t("ownWords")}</p>
      <Input value={draft.title} maxLength={helpLimits.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} aria-label={t("titleField")} placeholder={t("titleField")} className="min-h-11" />
      <Textarea rows={3} value={draft.text} maxLength={helpLimits.published} onChange={(event) => setDraft({ ...draft, text: event.target.value })} aria-label={t("textField")} placeholder={t("textField")} />
      {draft.kind === "issue" ? <div role="group" aria-label={t("state")} className="flex flex-wrap gap-2">{helpStates.map((id) => <button key={id} type="button" aria-pressed={draft.state === id} className={choice(draft.state === id)} onClick={() => setDraft({ ...draft, state: id })}>{h(`states.${id}`)}</button>)}</div>
        : <NativeSelect value={draft.picture ?? ""} aria-label={t("drawing")} onChange={(event) => setDraft({ ...draft, picture: event.target.value || null })} className="min-h-11">
          <NativeSelectOption value="">{t("noDrawing")}</NativeSelectOption>{illustrationGroups.help.map((name) => <NativeSelectOption key={name} value={name}>{t(`drawings.${name}`)}</NativeSelectOption>)}</NativeSelect>}
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">{t("showIt")}<Switch checked={draft.published} onCheckedChange={(on) => setDraft({ ...draft, published: on })} /></label>
      <div className="flex justify-end gap-2"><Button type="button" variant="secondary" className="min-h-11 rounded-full" onClick={() => setDraft(null)}>{h("cancel")}</Button>
        <Button type="submit" className="min-h-11 rounded-full" disabled={busy || !draft.title.trim()}>{t("save")}</Button></div>
    </form>}
    <p className="sr-only" role="status">{busy ? t("saving") : ""}</p>
  </div>;
}
