/** Harvest-owned composition of the existing staff review parts (DataTable, EmptyState, ConfirmDialog, Sheet, Field), as the Discover staff review; no new kit items. Notes: docs/ui-sources/857.md. */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import type { QueuedReadingPlan } from "@/server/reading-plans";
import { request, type RequestResult } from "@/hooks/use-request";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { formatReference } from "@/lib/bible/reference";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

type Published = { id: string; title: string; ministry: string };
type Tab = "pending" | "published";
type Load = "loading" | "ready" | "error" | "reauth";
type Selected = { kind: "pending"; item: QueuedReadingPlan } | { kind: "published"; item: Published } | null;

/** Both lists. A 401 (the sign-in is older than 15 minutes) is reported as `reauth`. */
async function loadLists(page: number) {
  const [queue, published] = await Promise.all([request<{ items: QueuedReadingPlan[] }>("/api/platform/reading-plans", { method: "GET" }),
    request<{ items: Published[]; next: number | null }>(`/api/platform/reading-plans?state=published&page=${page}`, { method: "GET" })]) as [RequestResult<{ items: QueuedReadingPlan[] }>, RequestResult<{ items: Published[]; next: number | null }>];
  if ([queue, published].some((result) => !result.ok && result.status === 401)) return { load: "reauth" as const };
  if (!queue.ok || !published.ok) return { load: "error" as const };
  return { load: "ready" as const, lists: { pending: queue.data.items, published: published.data.items, next: published.data.next } };
}

/** Reading plans for Harvest staff: what waits for review (read in full, then approve or reject) and what is published (take down). Reasons are shown to the ministry. */
export function StaffPlanReview() {
  const t = useTranslations("ReadingPlanStaff"), format = useFormatter();
  const [tab, setTab] = useState<Tab>("pending"), [page, setPage] = useState(1), [lists, setLists] = useState<{ pending: QueuedReadingPlan[]; published: Published[]; next: number | null } | null>(null);
  const [load, setLoad] = useState<Load>("loading"), [selected, setSelected] = useState<Selected>(null), [banner, setBanner] = useState("");
  const refresh = useCallback(async () => { setLoad("loading"); const next = await loadLists(page); if (next.lists) setLists(next.lists); setLoad(next.load); }, [page]);
  useEffect(() => { const timer = setTimeout(() => void refresh(), 0); return () => clearTimeout(timer); }, [refresh]);
  async function signInAgain() { if (await signOutDevice(undefined, { force: true }).catch(() => undefined) === null) return; window.location.replace("/sign-in?next=%2Fplatform%2Freading-plans"); }
  async function done(message: string) { setSelected(null); setBanner(message); await refresh(); }

  if (load === "reauth") return <Alert role="alert"><TriangleAlert aria-hidden="true" /><AlertTitle>{t("reauthTitle")}</AlertTitle>
    <AlertDescription className="space-y-3"><p>{t("reauthBody")}</p><Button type="button" size="responsive" onClick={() => void signInAgain()}>{t("reauthAction")}</Button></AlertDescription></Alert>;

  const review = (name: string, open: () => void) => <Button type="button" variant="outline" size="responsive" aria-label={t("reviewNamed", { name })} onClick={open}>{t("review")}</Button>;
  const rows = tab === "pending"
    ? (lists?.pending ?? []).map((item) => ({ id: item.id, label: item.draft.title, cells: { plan: <span className="break-words font-medium">{item.draft.title}</span>, ministry: <span className="break-words">{item.ministry}</span>,
      days: item.draft.days.length, submitted: format.dateTime(new Date(item.submittedAt), { dateStyle: "medium", timeZone: "UTC" }), actions: review(item.draft.title, () => setSelected({ kind: "pending", item })) } }))
    : (lists?.published ?? []).map((item) => ({ id: item.id, label: item.title, cells: { plan: <span className="break-words font-medium">{item.title}</span>, ministry: <span className="break-words">{item.ministry}</span>,
      actions: review(item.title, () => setSelected({ kind: "published", item })) } }));
  const columns = [{ id: "plan", header: t("columns.plan") }, { id: "ministry", header: t("columns.ministry") },
    ...(tab === "pending" ? [{ id: "days", header: t("columns.days") }, { id: "submitted", header: t("columns.submitted") }] : []), { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end" as const }];
  return <div className="min-w-0 space-y-4">
    {banner && <p role="status" className="rounded-md border bg-card px-3 py-2 text-sm">{banner}</p>}
    <DataTable label={t("tableLabel")} columns={columns} rows={rows} state={load === "loading" ? "loading" : load === "error" && !lists ? "error" : "ready"}
      tabs={{ label: t("tabsLabel"), value: tab, onValueChange: (value) => { setTab(value as Tab); setBanner(""); }, items: (["pending", "published"] as const).map((value) => ({ value, label: t(`tabs.${value}`) })) }}
      toolbar={{ actions: <Button type="button" variant="outline" size="responsive" disabled={load === "loading"} onClick={() => void refresh()}>{t("refresh")}</Button> }}
      error={<Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}<Button type="button" variant="outline" size="responsive" onClick={() => void refresh()}>{t("retry")}</Button></AlertDescription></Alert>}
      empty={<EmptyState icon={ShieldCheck} size="compact" title={t(`empty.${tab}`)} />} />
    {tab === "published" && (page > 1 || lists?.next) ? <div className="flex gap-2">
      <Button type="button" variant="outline" size="responsive" disabled={page === 1 || load === "loading"} onClick={() => setPage(page - 1)}>{t("previous")}</Button>
      <Button type="button" variant="outline" size="responsive" disabled={!lists?.next || load === "loading"} onClick={() => setPage(page + 1)}>{t("next")}</Button>
    </div> : null}
    <Sheet open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {selected && <PlanPanel key={selected.item.id} selected={selected} onDone={done} />}
      </SheetContent>
    </Sheet>
  </div>;
}

function PlanPanel({ selected, onDone }: { selected: NonNullable<Selected>; onDone: (message: string) => Promise<void> }) {
  const t = useTranslations("ReadingPlanStaff"), names = useTranslations("ReadingPlans");
  const [reason, setReason] = useState(""), [missing, setMissing] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState<"reject" | "suspend" | null>(null);
  const decided = { approve: "approved", reject: "rejected", suspend: "suspended" } as const;
  async function decide(decision: keyof typeof decided): Promise<string | void> {
    const body = { decision, ...(selected.kind === "pending" ? { version: selected.item.version } : {}), ...(decision === "approve" ? {} : { reason: reason.trim() }) };
    const result = await request(`/api/platform/reading-plans/${selected.item.id}/decision`, { method: "POST", body });
    if (result.ok) { await onDone(t(`decided.${decided[decision]}`)); return; }
    return result.status === 409 ? t("stale") : t("failed");
  }
  const ask = (decision: "reject" | "suspend") => { const empty = !reason.trim(); setMissing(empty); if (!empty) setConfirm(decision); };
  const draft = selected.kind === "pending" ? selected.item.draft : null;
  return <>
    <SheetHeader><SheetTitle className="break-words">{selected.kind === "pending" ? selected.item.draft.title : selected.item.title}</SheetTitle><SheetDescription className="break-words">{selected.item.ministry}</SheetDescription></SheetHeader>
    <div className="space-y-6 px-4 pb-4">
      {draft && <>
        {/* eslint-disable-next-line @next/next/no-img-element -- a redirect to a short-lived signed address */}
        {draft.cover && <img src={`/api/reading-plans/${selected.item.id}/cover?draft=1&v=${draft.cover}`} alt={t("coverAlt")} className="aspect-video w-full rounded-xl object-cover" data-review-cover="" />}
        {(draft.topics?.length ?? 0) > 0 && <p className="text-sm"><span className="font-medium">{t("topicsLabel")}: </span>{draft.topics.map((topic) => names(`topic.${topic}`)).join(", ")}</p>}
        {draft.description && <p className="whitespace-pre-line break-words text-sm">{draft.description}</p>}
        <ol aria-label={t("daysLabel")} className="divide-y text-sm">{draft.days.map((day, index) => <li key={index} className="py-2">
          <p className="font-medium">{t("day", { number: index + 1 })}</p>
          <p className="break-words">{day.passages.map((passage) => formatReference(passage)).join(", ")}</p>
          {day.devotional && <>
            {day.devotional.title && <p className="mt-1 break-words font-medium">{day.devotional.title}</p>}
            <p className="whitespace-pre-line break-words text-muted-foreground">{day.devotional.text}</p>
          </>}
          {day.note && <p className="whitespace-pre-line break-words text-muted-foreground">{day.note}</p>}
        </li>)}</ol>
      </>}
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <section aria-label={t("review")} className="space-y-3">
        <Field data-invalid={missing || undefined}><FieldLabel htmlFor="plan-reason">{t("reasonLabel")}</FieldLabel>
          <Textarea id="plan-reason" rows={3} maxLength={500} value={reason} aria-invalid={missing || undefined} aria-describedby={missing ? "plan-reason-error" : undefined} onChange={(event) => { setReason(event.target.value); setMissing(false); }} />
          {missing && <FieldError id="plan-reason-error">{t("reasonRequired")}</FieldError>}</Field>
        <div className="flex flex-wrap gap-2">
          {selected.kind === "pending" ? <>
            <Button type="button" size="responsive" disabled={busy} onClick={async () => { setBusy(true); setError(""); const problem = await decide("approve"); setBusy(false); if (problem) setError(problem); }}>{t("approve")}</Button>
            <Button type="button" variant="outline" size="responsive" disabled={busy} onClick={() => ask("reject")}>{t("reject")}</Button>
          </> : <Button type="button" variant="destructive" size="responsive" onClick={() => ask("suspend")}>{t("takeDown")}</Button>}
        </div>
      </section>
    </div>
    <ConfirmDialog open={confirm === "reject"} onOpenChange={(open) => { if (!open) setConfirm(null); }} title={t("confirmReject")} description={t("confirmRejectBody")} confirmLabel={t("reject")} cancelLabel={t("cancel")} onConfirm={() => decide("reject")} />
    <ConfirmDialog open={confirm === "suspend"} onOpenChange={(open) => { if (!open) setConfirm(null); }} title={t("confirmTakeDown")} description={t("confirmTakeDownBody")} confirmLabel={t("takeDown")} cancelLabel={t("cancel")} onConfirm={() => decide("suspend")} />
  </>;
}
